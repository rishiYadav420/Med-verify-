import { AlertTriangle, CheckCircle2, Clock, Pill, Trash2 } from "lucide-react";
import type { VerificationResult } from "../types/medicine";
import { OpticalBeacon } from "./OpticalBeacon";

interface VerificationResultPanelProps {
  result: VerificationResult | null;
  isLoading: boolean;
  error: string | null;
}

export function VerificationResultPanel({
  result,
  isLoading,
  error,
}: VerificationResultPanelProps) {
  const beaconStatus = isLoading
    ? "scanning"
    : result
      ? result.isReal
        ? "real"
        : "fake"
      : "idle";

  return (
    <section
      aria-label="Diagnostic Verification Readout"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6 h-full"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Diagnostic Readout
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Optical authenticity beacon · Strength · Benefits · Dosage schedule
          </p>
        </div>
        {result && !isLoading && (
          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap shrink-0">
            Confidence: {result.confidence}
          </span>
        )}
      </div>

      <OpticalBeacon
        status={beaconStatus}
        medicineName={result?.medicineName}
      />

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-rose-200 bg-rose-50 text-sm text-rose-800 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Verification Error</p>
            <p className="mt-0.5 text-rose-700">{error}</p>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="space-y-4 py-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-24 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-24 rounded-lg bg-slate-100 animate-pulse" />
          </div>
          <div className="h-32 rounded-lg bg-slate-100 animate-pulse" />
        </div>
      )}

      {!isLoading && !result && !error && (
        <div className="flex-1 flex flex-col justify-center py-8 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50 px-6">
          <p className="text-sm font-medium text-slate-700">
            No QR code or barcode analyzed yet
          </p>
          <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
            Upload a medicine QR code or barcode from your file, scan directly with your camera, or search by medicine name. Real medicine triggers a blinking green light with mg, benefits, and dosage time; counterfeit medicine triggers a blinking red light with disposal instructions.
          </p>
        </div>
      )}

      {!isLoading && result && result.isReal && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-500">
                <Pill className="w-3.5 h-3.5 text-emerald-600" />
                <span>Strength (mg)</span>
              </div>
              <p className="mt-2 text-2xl font-mono font-bold text-slate-900 tabular-nums">
                {result.mg}
              </p>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-500">
                <Clock className="w-3.5 h-3.5 text-sky-600" />
                <span>Dosage Time</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900 leading-snug">
                {result.dosageTime}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Benefits & Therapeutic Uses
            </p>
            {result.benefits.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {result.benefits.map((benefit, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                Standard therapeutic use verified. Consult your pharmacist or leaflet.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <span className="text-slate-400 block">Manufacturer</span>
              <span className="font-medium text-slate-800 mt-0.5 block">
                {result.manufacturer}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Batch / Lot</span>
              <span className="font-mono font-medium text-slate-800 mt-0.5 block tabular-nums">
                {result.batchNumber}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Expiry Date</span>
              <span className="font-mono font-medium text-slate-800 mt-0.5 block tabular-nums">
                {result.expiryDate}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Barcode</span>
              <span className="font-mono font-medium text-slate-800 mt-0.5 block tabular-nums truncate">
                {result.barcode || "Not encoded"}
              </span>
            </div>
          </div>

          <div className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
            <span className="font-semibold text-slate-700">Assessment: </span>
            {result.reason}
          </div>
        </div>
      )}

      {!isLoading && result && !result.isReal && (
        <div className="space-y-4">
          <div className="p-5 rounded-lg bg-rose-50/70 border border-rose-200 flex items-start gap-3.5">
            <Trash2 className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-base font-bold text-rose-950">
                It is fake. Throw it.
              </h4>
              <p className="mt-1 text-sm text-rose-900 leading-relaxed">
                Do not swallow, inject, or apply this product. Dispose of the pack safely right away and report it to your local pharmacy or health regulator.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Verification Findings
            </p>
            <p className="text-sm text-slate-800 leading-relaxed">
              {result.reason}
            </p>
            <div className="pt-2 border-t border-slate-200/80 text-xs text-slate-500 font-mono break-all">
              Detected Payload: {result.detectedQrText || "No valid pharmaceutical QR detected"}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
