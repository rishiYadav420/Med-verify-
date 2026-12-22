import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from "@zxing/library";
import jsQR from "jsqr";

export type DetectedCodeType = "qr" | "barcode" | "unknown";

export interface DecodedCodeResult {
  text: string;
  codeType: DetectedCodeType;
}

export interface ProcessedQrImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  qrText: string | null;
  codeType: DetectedCodeType;
}

let zxingReader: MultiFormatReader | null = null;
function getZxingReader(): MultiFormatReader {
  if (!zxingReader) {
    const reader = new MultiFormatReader();
    const hints = new Map();
    hints.set(DecodeHintType.TRY_HARDER, true);
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.QR_CODE,
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.ITF,
    ]);
    reader.setHints(hints);
    zxingReader = reader;
  }
  return zxingReader;
}

function tryJsQr(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "attemptBoth",
  });
  return decoded?.data ?? null;
}

function tryZxingCanvas(canvas: HTMLCanvasElement): DecodedCodeResult | null {
  if (canvas.width === 0 || canvas.height === 0) return null;
  try {
    const reader = getZxingReader();
    const luminance = new HTMLCanvasElementLuminanceSource(canvas);
    const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
    const result = reader.decode(bitmap);
    const text = result?.getText()?.trim();
    if (!text) return null;

    const fmt = result.getBarcodeFormat();
    const codeType: DetectedCodeType =
      fmt === BarcodeFormat.QR_CODE || fmt === BarcodeFormat.DATA_MATRIX
        ? "qr"
        : "barcode";
    return { text, codeType };
  } catch {
    return null;
  }
}

export function decodeCodeFromCanvas(
  canvas: HTMLCanvasElement
): DecodedCodeResult | null {
  // 1. Full-frame jsQR
  const fullQr = tryJsQr(canvas);
  if (fullQr) {
    return { text: fullQr, codeType: "qr" };
  }

  // 2. Full-frame ZXing (reads EAN-13, EAN-8, UPC-A, Code-128, Code-39, ITF, QR, DataMatrix)
  const fullZxing = tryZxingCanvas(canvas);
  if (fullZxing) {
    return fullZxing;
  }

  // 3. Center 65% crop for small QR/barcodes on medicine boxes & strips
  if (canvas.width >= 240 && canvas.height >= 240) {
    const cropW = Math.round(canvas.width * 0.65);
    const cropH = Math.round(canvas.height * 0.65);
    const startX = Math.round((canvas.width - cropW) / 2);
    const startY = Math.round((canvas.height - cropH) / 2);

    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = cropW;
    cropCanvas.height = cropH;
    const cropCtx = cropCanvas.getContext("2d", { willReadFrequently: true });
    if (cropCtx) {
      cropCtx.drawImage(canvas, startX, startY, cropW, cropH, 0, 0, cropW, cropH);
      const cropQr = tryJsQr(cropCanvas);
      if (cropQr) {
        return { text: cropQr, codeType: "qr" };
      }
      const cropZxing = tryZxingCanvas(cropCanvas);
      if (cropZxing) {
        return cropZxing;
      }
    }
  }

  // 4. Horizontal strip crop for 1D linear barcodes
  if (canvas.width >= 240 && canvas.height >= 160) {
    const stripW = Math.round(canvas.width * 0.85);
    const stripH = Math.round(canvas.height * 0.42);
    const startX = Math.round((canvas.width - stripW) / 2);
    const startY = Math.round((canvas.height - stripH) / 2);

    const stripCanvas = document.createElement("canvas");
    stripCanvas.width = stripW;
    stripCanvas.height = stripH;
    const stripCtx = stripCanvas.getContext("2d", { willReadFrequently: true });
    if (stripCtx) {
      stripCtx.drawImage(canvas, startX, startY, stripW, stripH, 0, 0, stripW, stripH);
      const stripZxing = tryZxingCanvas(stripCanvas);
      if (stripZxing) {
        return stripZxing;
      }
    }
  }

  return null;
}

export function decodeQrFromCanvas(canvas: HTMLCanvasElement): string | null {
  return decodeCodeFromCanvas(canvas)?.text ?? null;
}

interface NativeBarcodeResult {
  rawValue?: string;
  format?: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeBarcodeResult[]>;
}

type BarcodeDetectorConstructor = new (options?: {
  formats?: string[];
}) => NativeBarcodeDetector;

let cachedDetector: NativeBarcodeDetector | null | undefined;

function getNativeDetector(): NativeBarcodeDetector | null {
  if (cachedDetector !== undefined) return cachedDetector;
  if (typeof window === "undefined") {
    cachedDetector = null;
    return null;
  }
  const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
    .BarcodeDetector;
  if (!Ctor) {
    cachedDetector = null;
    return null;
  }
  try {
    cachedDetector = new Ctor({
      formats: [
        "qr_code",
        "data_matrix",
        "ean_13",
        "ean_8",
        "upc_a",
        "upc_e",
        "code_128",
        "code_39",
        "itf",
      ],
    });
  } catch {
    cachedDetector = null;
  }
  return cachedDetector;
}

export async function decodeCodeFromCanvasAsync(
  canvas: HTMLCanvasElement
): Promise<DecodedCodeResult | null> {
  const detector = getNativeDetector();
  if (detector) {
    try {
      const hits = await detector.detect(canvas);
      const hit = hits.find(
        (r) => typeof r.rawValue === "string" && r.rawValue.trim().length > 0
      );
      if (hit?.rawValue) {
        const fmt = (hit.format ?? "").toLowerCase();
        const codeType: DetectedCodeType =
          fmt === "qr_code" || fmt === "data_matrix" ? "qr" : "barcode";
        return { text: hit.rawValue.trim(), codeType };
      }
    } catch {
      // Fallback to jsQR + ZXing
    }
  }
  return decodeCodeFromCanvas(canvas);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read image file."));
    img.src = src;
  });
}

export async function processImageDataUrl(
  dataUrl: string,
  hintCodeType: DetectedCodeType = "unknown"
): Promise<ProcessedQrImage> {
  const img = await loadImage(dataUrl);
  const rawWidth = img.naturalWidth || img.width;
  const rawHeight = img.naturalHeight || img.height;

  // Decode QR or Barcode at high clarity first
  const decodeMaxEdge = 1600;
  let decodeWidth = rawWidth;
  let decodeHeight = rawHeight;
  if (decodeWidth > decodeMaxEdge || decodeHeight > decodeMaxEdge) {
    const ratio = Math.min(decodeMaxEdge / decodeWidth, decodeMaxEdge / decodeHeight);
    decodeWidth = Math.round(decodeWidth * ratio);
    decodeHeight = Math.round(decodeHeight * ratio);
  }

  const decodeCanvas = document.createElement("canvas");
  decodeCanvas.width = Math.max(1, decodeWidth);
  decodeCanvas.height = Math.max(1, decodeHeight);
  const decodeCtx = decodeCanvas.getContext("2d", { willReadFrequently: true });
  if (!decodeCtx) {
    throw new Error("Unable to initialize image canvas.");
  }

  decodeCtx.fillStyle = "#FFFFFF";
  decodeCtx.fillRect(0, 0, decodeCanvas.width, decodeCanvas.height);
  decodeCtx.drawImage(img, 0, 0, decodeCanvas.width, decodeCanvas.height);

  const decoded = await decodeCodeFromCanvasAsync(decodeCanvas);

  // Preserve sharp edges at 1280px max edge with 0.90 JPEG quality
  const sendMaxEdge = 1280;
  let sendWidth = decodeWidth;
  let sendHeight = decodeHeight;
  if (sendWidth > sendMaxEdge || sendHeight > sendMaxEdge) {
    const ratio = Math.min(sendMaxEdge / sendWidth, sendMaxEdge / sendHeight);
    sendWidth = Math.round(sendWidth * ratio);
    sendHeight = Math.round(sendHeight * ratio);
  }

  const sendCanvas = document.createElement("canvas");
  sendCanvas.width = Math.max(1, sendWidth);
  sendCanvas.height = Math.max(1, sendHeight);
  const sendCtx = sendCanvas.getContext("2d");
  if (!sendCtx) {
    throw new Error("Unable to prepare image for upload.");
  }

  sendCtx.fillStyle = "#FFFFFF";
  sendCtx.fillRect(0, 0, sendCanvas.width, sendCanvas.height);
  sendCtx.drawImage(decodeCanvas, 0, 0, sendCanvas.width, sendCanvas.height);

  const outMime = "image/jpeg";
  const normalizedDataUrl = sendCanvas.toDataURL(outMime, 0.9);
  const base64 = normalizedDataUrl.split(",")[1] ?? "";

  return {
    dataUrl: normalizedDataUrl,
    base64,
    mimeType: outMime,
    qrText: decoded?.text ?? null,
    codeType: decoded?.codeType ?? hintCodeType,
  };
}

export async function processUploadedFile(
  file: File,
  hintCodeType: DetectedCodeType = "unknown"
): Promise<ProcessedQrImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPEG, or WebP).");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Failed to read uploaded file."));
    reader.readAsDataURL(file);
  });

  return processImageDataUrl(rawDataUrl, hintCodeType);
}
