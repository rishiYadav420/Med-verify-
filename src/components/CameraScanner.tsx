import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, RefreshCw, ScanLine } from "lucide-react";
import {
  decodeCodeFromCanvasAsync,
  type DecodedCodeResult,
  type ProcessedQrImage,
} from "../utils/qrTools";

interface CameraScannerProps {
  isBusy: boolean;
  onCapture: (captured: ProcessedQrImage) => void;
}

export function CameraScanner({ isBusy, onCapture }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const autoLockedRef = useRef(false);
  const scanningRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectedLiveCode, setDetectedLiveCode] = useState<DecodedCodeResult | null>(null);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setDetectedLiveCode(null);
    scanningRef.current = false;
  }, []);

  const captureCurrentFrame = useCallback(
    async (preDecoded?: DecodedCodeResult | null) => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;

      const rawW = video.videoWidth || 1280;
      const rawH = video.videoHeight || 720;
      const maxEdge = 1280;
      const ratio =
        rawW > maxEdge || rawH > maxEdge ? Math.min(maxEdge / rawW, maxEdge / rawH) : 1;
      const width = Math.max(1, Math.round(rawW * ratio));
      const height = Math.max(1, Math.round(rawH * ratio));

      const canvas = canvasRef.current ?? document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, width, height);
      const decoded =
        preDecoded !== undefined ? preDecoded : await decodeCodeFromCanvasAsync(canvas);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
      const base64 = dataUrl.split(",")[1] ?? "";

      stopCamera();
      onCapture({
        dataUrl,
        base64,
        mimeType: "image/jpeg",
        qrText: decoded?.text ?? null,
        codeType: decoded?.codeType ?? "unknown",
      });
    },
    [onCapture, stopCamera]
  );

  const startCamera = useCallback(
    async (mode: "environment" | "user" = facingMode) => {
      setCameraError(null);
      setStarting(true);
      autoLockedRef.current = false;
      scanningRef.current = false;
      stopCamera();

      if (!navigator.mediaDevices?.getUserMedia) {
        setStarting(false);
        setCameraError(
          "Camera access is not supported in this browser. Please upload a QR or barcode image instead."
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "Camera permission was denied. Please allow camera access in your browser settings or upload a QR/barcode photo."
            : "Unable to start camera. Make sure a camera is connected and not used by another app.";
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [facingMode, stopCamera]
  );

  useEffect(() => {
    if (!cameraActive || isBusy) return;

    scanTimerRef.current = window.setInterval(() => {
      if (autoLockedRef.current || scanningRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return;

      scanningRef.current = true;
      const canvas = canvasRef.current ?? document.createElement("canvas");
      canvasRef.current = canvas;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        scanningRef.current = false;
        return;
      }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      void decodeCodeFromCanvasAsync(canvas)
        .then((decoded) => {
          if (decoded && !autoLockedRef.current) {
            autoLockedRef.current = true;
            setDetectedLiveCode(decoded);
            void captureCurrentFrame(decoded);
          }
        })
        .finally(() => {
          scanningRef.current = false;
        });
    }, 240);

    return () => {
      if (scanTimerRef.current !== null) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [cameraActive, isBusy, captureCurrentFrame]);

  useEffect(() => {
    void startCamera("environment");
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleCameraDirection = () => {
    const nextMode = facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextMode);
    if (cameraActive) {
      void startCamera(nextMode);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-[4/3] flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
        />

        {cameraActive && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
            <div className="relative w-60 h-44 sm:w-64 sm:h-48 border border-white/25 rounded-lg">
              <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-2 border-l-2 border-sky-400 rounded-tl" />
              <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-2 border-r-2 border-sky-400 rounded-tr" />
              <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-2 border-l-2 border-sky-400 rounded-bl" />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-2 border-r-2 border-sky-400 rounded-br" />
            </div>
            <div className="absolute bottom-3 inset-x-3 flex justify-center">
              <p className="px-3 py-1 rounded bg-slate-950/80 text-xs font-mono text-slate-100">
                {detectedLiveCode
                  ? `${detectedLiveCode.codeType === "barcode" ? "Barcode" : "QR"} locked — verifying medicine...`
                  : "Align medicine QR or Barcode inside frame"}
              </p>
            </div>
          </div>
        )}

        {!cameraActive && (
          <div className="flex flex-col items-center justify-center text-center p-6 max-w-sm">
            <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mb-3">
              <Camera className="w-5 h-5 text-sky-400" />
            </div>
            <p className="text-sm font-semibold text-white">
              Live Camera QR & Barcode Scanner
            </p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Grant camera access to scan a medicine QR code or linear barcode automatically.
            </p>
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              disabled={starting || isBusy}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              {starting ? "Starting Camera..." : "Allow Camera Access"}
            </button>
          </div>
        )}
      </div>

      {cameraError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 leading-relaxed"
        >
          {cameraError}
        </div>
      )}

      {cameraActive && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void captureCurrentFrame()}
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              Capture & Verify
            </button>
            <button
              type="button"
              onClick={handleToggleCameraDirection}
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Switch Lens
            </button>
          </div>

          <button
            type="button"
            onClick={stopCamera}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CameraOff className="w-4 h-4" />
            Stop Camera
          </button>
        </div>
      )}
    </div>
  );
}
