import { AlertOctagon, Radio, ShieldCheck } from "lucide-react";

interface OpticalBeaconProps {
  status: "idle" | "scanning" | "real" | "fake";
  medicineName?: string;
}

export function OpticalBeacon({ status, medicineName }: OpticalBeaconProps) {
  if (status === "real") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-emerald-50/80 border border-emerald-200 rounded-xl"
      >
        <div className="flex items-center gap-4">
          <div className="relative flex items-center justify-center w-14 h-14 rounded-full bg-emerald-950/10 border border-emerald-300 shrink-0">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-full bg-emerald-500 beacon-green block"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-emerald-800">
              <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-600" />
              <span className="text-xs font-mono font-semibold tracking-wider uppercase">
                Green Signal Active · Authentic Medicine
              </span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5 truncate">
              {medicineName || "Real Medicine Verified"}
            </h3>
          </div>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <span className="text-xs font-mono font-semibold text-emerald-700 uppercase tracking-wide">
            Status: Real
          </span>
        </div>
      </div>
    );
  }

  if (status === "fake") {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-rose-50 border border-rose-300 rounded-xl"
      >
        <div className="flex items-center gap-4">
          <div className="relative flex items-center justify-center w-14 h-14 rounded-full bg-rose-950/10 border border-rose-300 shrink-0">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-full bg-rose-600 beacon-red block"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-rose-800">
              <AlertOctagon className="w-5 h-5 shrink-0 text-rose-600" />
              <span className="text-xs font-mono font-semibold tracking-wider uppercase">
                Red Alert Blinking · Counterfeit Warning
              </span>
            </div>
            <h3 className="text-lg font-bold text-rose-950 mt-0.5">
              It is fake. Throw it.
            </h3>
          </div>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <span className="text-xs font-mono font-semibold text-rose-700 uppercase tracking-wide">
            Status: Fake
          </span>
        </div>
      </div>
    );
  }

  if (status === "scanning") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-4 p-5 bg-sky-50/70 border border-sky-200 rounded-xl"
      >
        <div className="flex items-center gap-4">
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-sky-100 border border-sky-200 shrink-0">
            <Radio className="w-6 h-6 text-sky-600 animate-spin" />
          </div>
          <div>
            <p className="text-xs font-mono font-semibold tracking-wider uppercase text-sky-700">
              Optical Analysis In Progress
            </p>
            <h3 className="text-base font-semibold text-slate-900 mt-0.5">
              Verifying QR signature and medicine formulation
            </h3>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-4 p-5 bg-slate-50 border border-slate-200 rounded-xl">
      <div className="flex items-center gap-4">
        <div className="flex items-center justify-center w-14 h-14 rounded-full bg-slate-200/70 border border-slate-300 shrink-0">
          <span className="w-6 h-6 rounded-full bg-slate-400 block" />
        </div>
        <div>
          <p className="text-xs font-mono font-semibold tracking-wider uppercase text-slate-500">
            Verification Beacon · Standby
          </p>
          <h3 className="text-base font-semibold text-slate-800 mt-0.5">
            Upload or scan a medicine QR code to begin
          </h3>
        </div>
      </div>
    </div>
  );
}
