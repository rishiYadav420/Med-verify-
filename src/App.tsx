import { useCallback, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { Camera, FileUp, RotateCcw, ScanBarcode, Upload } from "lucide-react";
import { CameraScanner } from "./components/CameraScanner";
import { MedicineNameChecker } from "./components/MedicineNameChecker";
import { VerificationResultPanel } from "./components/VerificationResultPanel";
import type { ScanHistoryItem, VerificationResult } from "./types/medicine";
import { processUploadedFile, type ProcessedQrImage } from "./utils/qrTools";

type InputMode = "upload" | "barcode" | "camera";

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);

  const [inputMode, setInputMode] = useState<InputMode>("upload");
  const [dragActive, setDragActive] = useState(false);
  const [activeImage, setActiveImage] = useState<ProcessedQrImage | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ScanHistoryItem[]>([]);

  const verifyProcessedImage = useCallback(
    async (
      processed: ProcessedQrImage,
      source: "upload" | "barcode" | "camera"
    ) => {
      setActiveImage(processed);
      setIsVerifying(true);
      setError(null);
      setResult(null);

      const resolvedCodeType =
        processed.codeType !== "unknown"
          ? processed.codeType
          : source === "barcode"
            ? "barcode"
            : "unknown";

      try {
        const response = await fetch("/api/verify-medicine", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: processed.base64,
            mimeType: processed.mimeType,
            qrText: processed.qrText ?? "",
            codeType: resolvedCodeType,
          }),
        });

        const rawText = await response.text();
        let payload: (VerificationResult & { error?: string }) | null = null;
        try {
          payload = JSON.parse(rawText) as VerificationResult & {
            error?: string;
          };
        } catch {
          payload = null;
        }

        if (!response.ok) {
          throw new Error(
            payload?.error ||
              `Verification server returned status ${response.status}. Please try again.`
          );
        }

        if (!payload || typeof payload.isReal !== "boolean") {
          throw new Error(
            "Verification server returned an unexpected format. Please try again."
          );
        }

        setResult(payload);

        const nowLabel = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });

        setHistory((prev) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: nowLabel,
            source:
              processed.codeType === "barcode" || source === "barcode"
                ? "barcode"
                : source,
            previewUrl: processed.dataUrl,
            result: payload,
          },
          ...prev.slice(0, 7),
        ]);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Verification failed. Please try again.";
        setError(msg);
      } finally {
        setIsVerifying(false);
      }
    },
    []
  );

  const verifyMedicineByName = useCallback(async (medicineName: string) => {
    setActiveImage(null);
    setIsVerifying(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/verify-medicine-name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicineName }),
      });

      const rawText = await response.text();
      let payload: (VerificationResult & { error?: string }) | null = null;
      try {
        payload = JSON.parse(rawText) as VerificationResult & {
          error?: string;
        };
      } catch {
        payload = null;
      }

      if (!response.ok) {
        throw new Error(
          payload?.error ||
            `Verification server returned status ${response.status}. Please try again.`
        );
      }

      if (!payload || typeof payload.isReal !== "boolean") {
        throw new Error(
          "Verification server returned an unexpected format. Please try again."
        );
      }

      setResult(payload);

      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowLabel,
          source: "name",
          previewUrl: "",
          result: payload,
        },
        ...prev.slice(0, 7),
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Name verification failed. Please try again.";
      setError(msg);
    } finally {
      setIsVerifying(false);
    }
  }, []);

  const handleFileSelected = useCallback(
    async (file: File, sourceMode: "upload" | "barcode" = "upload") => {
      setError(null);
      try {
        const processed = await processUploadedFile(file);
        await verifyProcessedImage(processed, sourceMode);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to read medicine code image."
        );
      }
    },
    [verifyProcessedImage]
  );

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setInputMode("upload");
      void handleFileSelected(file, "upload");
    }
    event.target.value = "";
  };

  const handleBarcodeInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setInputMode("barcode");
      void handleFileSelected(file, "barcode");
    }
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(
        file,
        inputMode === "barcode" ? "barcode" : "upload"
      );
    }
  };

  const handleReset = () => {
    setActiveImage(null);
    setResult(null);
    setError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Attribution Ribbon */}
      <div className="bg-slate-900 text-slate-100 border-b border-slate-800">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-9 flex items-center justify-between text-xs">
          <span className="font-semibold tracking-wide text-white">
            Made by Rishi Yadav
          </span>
          <span className="text-slate-400 hidden sm:inline">
            Optical Medicine QR & Barcode Authentication Console
          </span>
        </div>
      </div>

      {/* Three-Zone Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#scanner"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            MedVerify
          </a>

          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#scanner"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              QR & Barcode Scanner
            </a>
            <a
              href="#history"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Recent Checks
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Scan
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 space-y-10">
        {/* Hero Title */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance max-w-2xl">
              Medicine QR & Barcode Authenticity Verifier
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 max-w-2xl leading-relaxed">
              Upload a medicine QR code or barcode image from your device, or scan directly with your camera. Authentic codes blink green with strength in mg, therapeutic benefits, and dosage time. Counterfeit codes blink red with disposal guidance.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
            Green Light = Real · Red Light = Fake
          </div>
        </section>

        {/* Split Diagnostic Workspace */}
        <section
          id="scanner"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        >
          {/* Left Column: Upload & Camera Input */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h2 className="text-base font-semibold text-slate-900">
                Code Capture Input
              </h2>
              <div
                role="tablist"
                aria-label="Input Source"
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "upload"}
                  onClick={() => setInputMode("upload")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === "upload"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload QR
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "barcode"}
                  onClick={() => setInputMode("barcode")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === "barcode"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  Upload Barcode
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "camera"}
                  onClick={() => setInputMode("camera")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === "camera"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  Use Camera
                </button>
              </div>
            </div>

            {inputMode === "upload" || inputMode === "barcode" ? (
              <div className="space-y-4 flex-1 flex flex-col">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <input
                  ref={barcodeInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBarcodeInputChange}
                  className="hidden"
                />

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (inputMode === "barcode") {
                      barcodeInputRef.current?.click();
                    } else {
                      fileInputRef.current?.click();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (inputMode === "barcode") {
                        barcodeInputRef.current?.click();
                      } else {
                        fileInputRef.current?.click();
                      }
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`flex-1 min-h-[260px] rounded-xl border-2 border-dashed transition-colors flex flex-col items-center justify-center text-center p-6 cursor-pointer ${
                    dragActive
                      ? "border-sky-500 bg-sky-50/70"
                      : "border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50"
                  }`}
                >
                  <div className="w-12 h-12 rounded-full bg-white border border-slate-200 flex items-center justify-center mb-3">
                    {inputMode === "barcode" ? (
                      <ScanBarcode className="w-5 h-5 text-sky-600" />
                    ) : (
                      <FileUp className="w-5 h-5 text-sky-600" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {inputMode === "barcode"
                      ? "Click to upload medicine barcode"
                      : "Click to upload medicine QR code"}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
                    {inputMode === "barcode"
                      ? "Choose a 1D EAN-13 / UPC / GS1 barcode image or drag and drop a PNG, JPEG, or WebP photo here."
                      : "Choose a QR image file from your device or drag and drop a PNG, JPEG, or WebP photo here."}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInputMode("upload");
                        fileInputRef.current?.click();
                      }}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        inputMode === "upload"
                          ? "bg-sky-600 hover:bg-sky-700 text-white"
                          : "bg-white border border-slate-300 hover:bg-slate-100 text-slate-800"
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload QR
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInputMode("barcode");
                        barcodeInputRef.current?.click();
                      }}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        inputMode === "barcode"
                          ? "bg-sky-600 hover:bg-sky-700 text-white"
                          : "bg-white border border-slate-300 hover:bg-slate-100 text-slate-800"
                      }`}
                    >
                      <ScanBarcode className="w-3.5 h-3.5" />
                      Upload Barcode
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <CameraScanner
                isBusy={isVerifying}
                onCapture={(captured) => {
                  void verifyProcessedImage(captured, "camera");
                }}
              />
            )}

            {/* Captured / Uploaded Preview Card */}
            {activeImage && (
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-3.5">
                <img
                  src={activeImage.dataUrl}
                  alt="Scanned medicine code"
                  className="w-16 h-16 rounded-md object-contain bg-white border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900">
                    {activeImage.codeType === "barcode" || inputMode === "barcode"
                      ? "Active Barcode Image"
                      : "Active QR Image"}
                  </p>
                  <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                    {activeImage.qrText
                      ? activeImage.qrText
                      : "Optical vision inspection"}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void verifyProcessedImage(
                        activeImage,
                        activeImage.codeType === "barcode" || inputMode === "barcode"
                          ? "barcode"
                          : "upload"
                      )
                    }
                    disabled={isVerifying}
                    className="mt-2 text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isVerifying ? "Verifying..." : "Re-run Verification"}
                  </button>
                </div>
              </div>
            )}

            <MedicineNameChecker
              isBusy={isVerifying}
              onVerifyName={(name) => {
                void verifyMedicineByName(name);
              }}
              onReset={handleReset}
            />
          </div>

          {/* Right Column: Diagnostic Readout & Blinking Beacon */}
          <div className="lg:col-span-7">
            <VerificationResultPanel
              result={result}
              isLoading={isVerifying}
              error={error}
            />
          </div>
        </section>

        {/* Recent Verification Log */}
        <section
          id="history"
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Verification Log
            </h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {history.length} {history.length === 1 ? "Check" : "Checks"}
            </span>
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Your verified medicine scans from this session will appear here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-mono uppercase text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Time</th>
                    <th className="py-2.5 pr-4 font-medium">Signal</th>
                    <th className="py-2.5 pr-4 font-medium">Medicine</th>
                    <th className="py-2.5 pr-4 font-medium">Strength</th>
                    <th className="py-2.5 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {item.timestamp}
                      </td>
                      <td className="py-3 pr-4 text-xs font-mono font-semibold whitespace-nowrap">
                        {item.result.isReal ? (
                          <span className="text-emerald-700">
                            ● Real (Green)
                          </span>
                        ) : (
                          <span className="text-rose-700">
                            ✖ Fake (Red)
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {item.result.medicineName}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {item.result.mg}
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setResult(item.result);
                            setError(null);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                        >
                          View Readout
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Made by Rishi Yadav · MedVerify</span>
          <span>
            Always consult a licensed pharmacist or doctor before taking medication.
          </span>
        </div>
      </footer>
    </div>
  );
}
