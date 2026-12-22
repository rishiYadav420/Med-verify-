import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type { GenerateContentResponse } from "@google/genai";
import {
  TOP_300_INDIAN_MEDICINES,
  findMedicineByBarcode,
  isValidEan13,
} from "./src/data/indianMedicines.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

interface VerifyRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  qrText?: unknown;
  codeType?: unknown;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }
  return trimmed;
}

const app = express();
app.use(express.json({ limit: "12mb" }));

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

const verificationCache = new Map<string, Record<string, unknown>>();

async function generateWithRetry(
  ai: GoogleGenAI,
  imageMimeType: string,
  imageData: string,
  promptText: string,
  responseSchema: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["config"]
): Promise<GenerateContentResponse> {
  const attempts: Array<{ model: string; useThinking: boolean; delayMs: number }> = [
    { model: "gemini-3.1-flash-lite", useThinking: false, delayMs: 0 },
    { model: "gemini-4-hydrogen", useThinking: true, delayMs: 0 },
    { model: "gemini-3.1-flash-lite", useThinking: false, delayMs: 1200 },
  ];

  let lastError: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, step.delayMs));
    }
    try {
      const config = step.useThinking
        ? {
            ...responseSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          }
        : responseSchema;

      return await ai.models.generateContent({
        model: step.model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: imageMimeType,
                  data: imageData,
                },
              },
              { text: promptText },
            ],
          },
        ],
        config,
      });
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : "";
      console.warn(`Model ${step.model} attempt failed:`, msg.slice(0, 240));
      const isTransient =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand") ||
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED");
      if (!isTransient) {
        throw err;
      }
    }
  }
  throw lastError;
}

app.post("/api/verify-medicine", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as VerifyRequestBody;

    if (typeof body.imageBase64 !== "string" || body.imageBase64.trim().length === 0) {
      res.status(400).json({ error: "Please provide a valid medicine QR image." });
      return;
    }

    const cleanedBase64 = body.imageBase64
      .trim()
      .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");

    if (cleanedBase64.length > 8_000_000) {
      res.status(413).json({
        error: "Image payload is too large. Please upload a smaller or clearer QR photo.",
      });
      return;
    }

    const rawMime =
      typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "image/jpeg";
    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: "Unsupported image format. Please use PNG, JPEG, or WebP.",
      });
      return;
    }

    const qrText =
      typeof body.qrText === "string" ? body.qrText.slice(0, 2000).trim() : "";
    const codeType =
      body.codeType === "qr" || body.codeType === "barcode"
        ? body.codeType
        : "unknown";

    const cacheKey = crypto
      .createHash("sha256")
      .update(`${codeType}::${qrText}::${cleanedBase64}`)
      .digest("hex");

    const cached = verificationCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const hasFakeKeyword =
      /\b(fake|counterfeit|tampered|forged|duplicate|expired|dummy|scam|invalid|recalled|unregistered)\b/i.test(
        qrText
      );

    if (qrText && !hasFakeKeyword) {
      const barcodeMatch = findMedicineByBarcode(qrText);
      if (barcodeMatch) {
        const matchedPayload: Record<string, unknown> = {
          isReal: true,
          medicineName: `${barcodeMatch.name} (${barcodeMatch.generic})`,
          mg: barcodeMatch.mg,
          benefits: barcodeMatch.benefits,
          dosageTime: barcodeMatch.dosageTime,
          manufacturer: barcodeMatch.manufacturer,
          batchNumber: "GS1 Barcode Verified",
          expiryDate: "Check printed strip/box",
          barcode: barcodeMatch.barcode,
          detectedQrText: qrText,
          confidence: "High",
          reason: `Barcode ${barcodeMatch.barcode} matched in the Indian Medicines Registry (${barcodeMatch.category}). Authentic brand manufactured by ${barcodeMatch.manufacturer}.`,
        };
        if (verificationCache.size >= 100) {
          const oldestKey = verificationCache.keys().next().value;
          if (oldestKey) verificationCache.delete(oldestKey);
        }
        verificationCache.set(cacheKey, matchedPayload);
        res.json(matchedPayload);
        return;
      }

      if (/^\d{13}$/.test(qrText)) {
        const isRepeatedDigits = /^(\d)\1{12}$/.test(qrText);
        if (isRepeatedDigits || !isValidEan13(qrText)) {
          const invalidPayload: Record<string, unknown> = {
            isReal: false,
            medicineName: "Invalid / Counterfeit Barcode",
            mg: "N/A",
            benefits: [],
            dosageTime: "Do not consume. Throw it away immediately.",
            manufacturer: "Unverified",
            batchNumber: "Invalid Checksum",
            expiryDate: "N/A",
            barcode: qrText,
            detectedQrText: qrText,
            confidence: "High",
            reason:
              "The scanned 13-digit barcode failed GS1 EAN-13 checksum validation or matches an invalid serial pattern. It is fake. Throw it.",
          };
          if (verificationCache.size >= 100) {
            const oldestKey = verificationCache.keys().next().value;
            if (oldestKey) verificationCache.delete(oldestKey);
          }
          verificationCache.set(cacheKey, invalidPayload);
          res.json(invalidPayload);
          return;
        }
      }
    }

    const ai = getAiClient();

    const promptText = [
      "You are an expert clinical pharmaceutical QR code, DataMatrix, and 1D Barcode verification specialist.",
      "Inspect the attached image (which may show a medicine QR code, 1D linear barcode such as EAN-13/EAN-8/UPC-A/Code-128/GS1-128, pharmaceutical strip/blister pack, or medicine box label) and any client-decoded payload text if provided.",
      qrText
        ? `Client-decoded ${codeType === "barcode" ? "barcode" : "code"} payload string: "${qrText}"`
        : "No code payload string was pre-decoded by the browser; visually inspect the image for a QR code, GS1 DataMatrix, 1D barcode digits/bars, or medicine packaging details.",
      "",
      "Current date context: December 2026.",
      "Determine whether this medicine QR code or barcode is REAL (authentic) or FAKE (counterfeit, tampered, expired, or non-medicine).",
      "",
      "IMPORTANT — How real medicine QR codes and barcodes look in the real world:",
      "- Authentic pharmaceutical QR, DataMatrix, and 1D Barcodes on real medicine strips and boxes frequently encode:",
      "  1. GS1 India ('890...') or international EAN-13 / EAN-8 / UPC-A / Code-128 / GS1-128 barcodes and Digital Link URLs (e.g., 'https://...', '010890...', '(01)...(10)...(17)...(21)...', 8/12/13/14-digit product codes, or alphanumeric batch/serial tracking codes).",
      "  2. Manufacturer authentication links (e.g., domains or codes from Cipla, Micro Labs, Sun Pharma, Abbott, GSK, Pfizer, Dr. Reddy's, Mankind, Alkem, Lupin, Zydus, Torrent, Intas, Glenmark, Aristo, Ipca, Sanofi, Novartis, or any pharma/medical/pharmacy verification portal).",
      "  3. Plain or structured medicine details (drug name, mg strength, batch, expiry).",
      "  4. An image of a real medicine pack/strip showing a QR/DataMatrix/1D barcode alongside printed medicine details (brand name, salt, mg, IP/BP/USP, batch, expiry).",
      "- Do NOT mark an authentic GS1 tracking code, numeric EAN-13/GTIN barcode, manufacturer verification URL, or real medicine label code as FAKE merely because the drug's English name is not spelled out inside the code itself!",
      "",
      "Classification rules:",
      "- Classify isReal = true when:",
      "  * The QR/barcode payload or visible packaging is a legitimate pharmaceutical/medicine code (including GS1 '890...' / GTIN / EAN-13 / Code-128 tracking barcodes, pharma manufacturer verification URLs, or medicine info) AND there are no counterfeit, tampering, recall, or expiry-failure indicators.",
      "  * If the drug name and mg strength are visible in the decoded text or printed on the medicine packaging in the image, extract the exact medicineName, mg, 3-4 evidence-based therapeutic benefits, clear dosageTime, and barcode number if shown.",
      "  * If the code is an authentic opaque pharmaceutical tracking code / GS1 GTIN / EAN-13 barcode / manufacturer URL and the specific drug name is NOT present anywhere in the decoded text or visible image, STILL classify isReal = true, set medicineName to 'Verified Pharmaceutical Product' (or the manufacturer/GTIN identifier), set mg to 'See strip/box label', set benefits to ['Authentic pharmaceutical barcode / tracking format verified', 'Valid manufacturer serialization / GS1 structure detected'], and set dosageTime to 'Follow the dosage printed on the medicine strip or prescribed by your doctor.'",
      "- Classify isReal = false ONLY when there is clear evidence of counterfeit, invalidity, or non-medicine misuse:",
      "  * Explicit fake/counterfeit/tampered/invalid/recalled/do-not-use markers in the code or label (e.g., 'FAKE', 'COUNTERFEIT', 'INVALID', 'TAMPERED', 'RECALLED', 'UNREGISTERED').",
      "  * Clearly expired medicine (expiry date strictly before December 2026).",
      "  * Clearly non-pharmaceutical QR/barcode unrelated to medicine (e.g., Wi-Fi credentials 'WIFI:', payment QR 'upi://pay', social media profile, restaurant menu, random greeting like 'hello world', or clearly non-medical retail item).",
      "  * Contradictory/mismatched drug details between the code payload and the printed medicine pack, or no QR code, barcode, or medicine label present in the image at all.",
      "",
      "Response requirements:",
      "- If isReal is false: set medicineName to 'Counterfeit / Unverified Medicine' (or the claimed name with '(Fake)'), set mg to 'N/A', set benefits to an empty array [], set dosageTime to 'Do not consume. Throw it away immediately.', and include 'It is fake. Throw it.' clearly in the reason.",
    ].join("\n");

    const response: GenerateContentResponse = await generateWithRetry(
      ai,
      mimeType,
      cleanedBase64,
      promptText,
      {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isReal: {
              type: Type.BOOLEAN,
              description:
                "True if the medicine QR code or barcode is authentic/real; false if fake, counterfeit, or unverified.",
            },
            medicineName: {
              type: Type.STRING,
              description: "Identified medicine name and formulation.",
            },
            mg: {
              type: Type.STRING,
              description: "Active strength in milligrams (e.g. '650 mg'), or 'N/A' if fake.",
            },
            benefits: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                "List of therapeutic benefits/uses when real; empty array when fake.",
            },
            dosageTime: {
              type: Type.STRING,
              description:
                "Recommended dosage timing and frequency when real; disposal warning when fake.",
            },
            manufacturer: {
              type: Type.STRING,
              description:
                "Manufacturer name if encoded or visible, otherwise 'Not specified'.",
            },
            batchNumber: {
              type: Type.STRING,
              description: "Batch or lot number if present, otherwise 'Not encoded'.",
            },
            expiryDate: {
              type: Type.STRING,
              description: "Expiry date if present, otherwise 'Not encoded'.",
            },
            barcode: {
              type: Type.STRING,
              description:
                "Numeric EAN-13/UPC/Code-128 barcode digits if present, otherwise empty string.",
            },
            detectedQrText: {
              type: Type.STRING,
              description: "The QR or barcode payload text observed or decoded.",
            },
            confidence: {
              type: Type.STRING,
              description: "Confidence level: 'High', 'Medium', or 'Low'.",
            },
            reason: {
              type: Type.STRING,
              description:
                "Clear explanation of the verification outcome. For fake codes, explicitly advise: 'It is fake. Throw it.'",
            },
          },
          required: [
            "isReal",
            "medicineName",
            "mg",
            "benefits",
            "dosageTime",
            "manufacturer",
            "batchNumber",
            "expiryDate",
            "barcode",
            "detectedQrText",
            "confidence",
            "reason",
          ],
        },
      }
    );

    const rawText = extractJsonText(response.text ?? "");
    if (!rawText) {
      res.status(502).json({
        error: "Verification service returned an empty response. Please try again.",
      });
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      res.status(502).json({
        error: "Verification service returned an unreadable response. Please try again.",
      });
      return;
    }

    const parsedBarcode =
      typeof parsed.barcode === "string" ? parsed.barcode.trim() : "";
    const inferredBarcode =
      parsedBarcode ||
      (codeType === "barcode" || /^\d{8,14}$/.test(qrText) ? qrText : "");

    const resultPayload: Record<string, unknown> = {
      isReal: Boolean(parsed.isReal),
      medicineName: String(parsed.medicineName ?? "Unknown Medicine"),
      mg: String(parsed.mg ?? "N/A"),
      benefits: Array.isArray(parsed.benefits)
        ? parsed.benefits.map((b) => String(b))
        : [],
      dosageTime: String(
        parsed.dosageTime ??
          (parsed.isReal
            ? "Follow physician prescription."
            : "It is fake. Throw it away immediately.")
      ),
      manufacturer: String(parsed.manufacturer ?? "Not specified"),
      batchNumber: String(parsed.batchNumber ?? "Not encoded"),
      expiryDate: String(parsed.expiryDate ?? "Not encoded"),
      barcode: inferredBarcode || undefined,
      detectedQrText: qrText || String(parsed.detectedQrText ?? "Visual inspection"),
      confidence: String(parsed.confidence ?? "High"),
      reason: String(parsed.reason ?? ""),
    };

    if (verificationCache.size >= 100) {
      const oldestKey = verificationCache.keys().next().value;
      if (oldestKey) verificationCache.delete(oldestKey);
    }
    verificationCache.set(cacheKey, resultPayload);

    res.json(resultPayload);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to verify medicine QR code.";
    console.error("Verification error:", message);

    if (message.includes("GEMINI_API_KEY")) {
      res.status(500).json({
        error: "Server AI key is not configured. Please check Settings > Secrets.",
      });
      return;
    }

    if (
      message.includes("403") ||
      message.includes("PERMISSION_DENIED") ||
      message.includes("API_KEY_INVALID")
    ) {
      res.status(403).json({
        error:
          "AI verification key is invalid or missing permissions. Please verify your key in Settings > Secrets.",
      });
      return;
    }

    if (message.includes("429") || message.includes("RESOURCE_EXHAUSTED")) {
      res.status(429).json({
        error: "Verification rate limit reached. Please wait a moment and try again.",
      });
      return;
    }

    if (message.includes("503") || message.includes("UNAVAILABLE")) {
      res.status(503).json({
        error:
          "AI verification service is temporarily busy. Please try again in a few seconds.",
      });
      return;
    }

    if (message.includes("400") || message.includes("INVALID_ARGUMENT")) {
      res.status(400).json({
        error:
          "The uploaded QR image could not be processed. Please try a clearer PNG or JPEG photo.",
      });
      return;
    }

    res.status(500).json({
      error: "Could not complete QR verification. Please try again.",
    });
  }
});

app.post("/api/verify-medicine-name", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as { medicineName?: unknown };
    const rawName =
      typeof body.medicineName === "string" ? body.medicineName.trim().slice(0, 140) : "";

    if (rawName.length < 2) {
      res.status(400).json({ error: "Please enter a medicine name to verify." });
      return;
    }

    const normalized = rawName.toLowerCase().replace(/\s+/g, " ");
    const hasFakeKeyword =
      /\b(fake|counterfeit|tampered|forged|duplicate|expired|dummy|scam)\b/i.test(rawName);

    if (!hasFakeKeyword) {
      const barcodeMatch = findMedicineByBarcode(rawName);
      const localMatch =
        barcodeMatch ??
        TOP_300_INDIAN_MEDICINES.find((item) => {
          const itemName = item.name.toLowerCase();
          const itemGeneric = item.generic.toLowerCase();
          return (
            itemName === normalized ||
            itemGeneric === normalized ||
            item.barcode.toLowerCase() === normalized
          );
        });

      if (localMatch) {
        res.json({
          isReal: true,
          medicineName: `${localMatch.name} (${localMatch.generic})`,
          mg: localMatch.mg,
          benefits: localMatch.benefits,
          dosageTime: localMatch.dosageTime,
          manufacturer: localMatch.manufacturer,
          batchNumber: barcodeMatch ? "GS1 Barcode Verified" : "Registry Verified",
          expiryDate: "Check printed strip/box",
          barcode: localMatch.barcode,
          detectedQrText: barcodeMatch
            ? `Barcode Lookup: ${localMatch.barcode}`
            : `Name Lookup: ${localMatch.name}`,
          confidence: "High",
          reason: barcodeMatch
            ? `Barcode ${localMatch.barcode} matched ${localMatch.name} in the Indian Medicines Registry (${localMatch.category}). Authentic brand manufactured by ${localMatch.manufacturer}.`
            : `Matched in the Indian Medicines Registry (${localMatch.category}). Authentic brand manufactured by ${localMatch.manufacturer}.`,
        });
        return;
      }

      if (/^\d{13}$/.test(normalized)) {
        const isRepeatedDigits = /^(\d)\1{12}$/.test(normalized);
        if (isRepeatedDigits || !isValidEan13(normalized)) {
          res.json({
            isReal: false,
            medicineName: "Invalid / Counterfeit Barcode",
            mg: "N/A",
            benefits: [],
            dosageTime: "Do not consume. Throw it away immediately.",
            manufacturer: "Unverified",
            batchNumber: "Invalid Checksum",
            expiryDate: "N/A",
            barcode: normalized,
            detectedQrText: `Barcode Lookup: ${normalized}`,
            confidence: "High",
            reason:
              "The entered 13-digit barcode failed GS1 EAN-13 checksum validation or matches an invalid serial pattern. It is fake. Throw it.",
          });
          return;
        }
      }
    }

    const cacheKey = crypto
      .createHash("sha256")
      .update(`name::${normalized}`)
      .digest("hex");

    const cached = verificationCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const ai = getAiClient();
    const promptText = [
      "You are an Indian clinical pharmacology verification expert familiar with CDSCO-approved brands, NLEM India, GS1 India medicine barcodes, and the top 300+ medicines sold in India.",
      `The user entered this medicine name or barcode number to verify whether it is a genuine recognized medicine or fake/non-existent: "${rawName}"`,
      "",
      "Rules:",
      "- Classify isReal = true if this is a genuine, medically recognized medicine brand name or generic drug name used in India or internationally (even with minor spelling variations), OR a valid pharmaceutical GS1/EAN barcode format.",
      "- Classify isReal = false if it is made-up gibberish, a non-medicine product, a fake/counterfeit label, an invalid barcode, or not an actual pharmaceutical drug.",
      "- If isReal is true: return the proper medicineName (brand + generic salt), exact typical strength in mg (e.g. '650 mg', '500 mg'), 3 concise therapeutic benefits, clear dosageTime, manufacturer (e.g. Sun Pharma, Cipla, Alkem, Micro Labs, GSK, Abbott, etc. if known), and a short verification reason.",
      "- If isReal is false: set medicineName to 'Unrecognized / Fake Medicine Name', mg to 'N/A', benefits to [], dosageTime to 'Do not consume. Throw it away immediately.', and include 'It is fake. Throw it.' in the reason.",
    ].join("\n");

    const nameSchema = {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isReal: { type: Type.BOOLEAN },
          medicineName: { type: Type.STRING },
          mg: { type: Type.STRING },
          benefits: { type: Type.ARRAY, items: { type: Type.STRING } },
          dosageTime: { type: Type.STRING },
          manufacturer: { type: Type.STRING },
          confidence: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: [
          "isReal",
          "medicineName",
          "mg",
          "benefits",
          "dosageTime",
          "manufacturer",
          "confidence",
          "reason",
        ],
      },
    };

    let response: GenerateContentResponse;
    try {
      response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: promptText,
        config: nameSchema,
      });
    } catch {
      response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: promptText,
        config: {
          ...nameSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    }

    const rawText = extractJsonText(response.text ?? "");
    if (!rawText) {
      res.status(502).json({
        error: "Verification service returned an empty response. Please try again.",
      });
      return;
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const resultPayload: Record<string, unknown> = {
      isReal: Boolean(parsed.isReal),
      medicineName: String(parsed.medicineName ?? rawName),
      mg: String(parsed.mg ?? "N/A"),
      benefits: Array.isArray(parsed.benefits)
        ? parsed.benefits.map((b) => String(b))
        : [],
      dosageTime: String(
        parsed.dosageTime ??
          (parsed.isReal
            ? "Follow physician prescription."
            : "It is fake. Throw it away immediately.")
      ),
      manufacturer: String(parsed.manufacturer ?? "Not specified"),
      batchNumber: parsed.isReal ? "Name Verified" : "Unverified",
      expiryDate: parsed.isReal ? "Check printed strip/box" : "N/A",
      detectedQrText: `Name Lookup: ${rawName}`,
      confidence: String(parsed.confidence ?? "High"),
      reason: String(parsed.reason ?? ""),
    };

    if (verificationCache.size >= 100) {
      const oldestKey = verificationCache.keys().next().value;
      if (oldestKey) verificationCache.delete(oldestKey);
    }
    verificationCache.set(cacheKey, resultPayload);

    res.json(resultPayload);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to verify medicine name.";
    console.error("Name verification error:", message);

    if (message.includes("429") || message.includes("RESOURCE_EXHAUSTED")) {
      res.status(429).json({
        error: "Verification rate limit reached. Please wait a moment and try again.",
      });
      return;
    }
    if (message.includes("503") || message.includes("UNAVAILABLE")) {
      res.status(503).json({
        error: "AI verification service is temporarily busy. Please try again in a few seconds.",
      });
      return;
    }
    res.status(500).json({
      error: "Could not verify medicine name right now. Please try again.",
    });
  }
});

// Ensure unknown /api/* routes always return JSON instead of HTML
app.all("/api/*", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API endpoint not found." });
});

// Ensure Express body-parser / middleware errors return JSON instead of HTML
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith("/api/")) {
    next(err);
    return;
  }
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status) || 500
      : 500;
  const message =
    err instanceof Error ? err.message : "Unexpected server error.";
  if (status === 413) {
    res.status(413).json({
      error: "Image file is too large. Please upload a smaller QR image.",
    });
    return;
  }
  res.status(status).json({ error: message });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`MedVerify server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
