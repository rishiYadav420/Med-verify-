import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { RotateCcw, Search } from "lucide-react";
import {
  TOP_300_INDIAN_MEDICINES,
  findLocalIndianMedicines,
  type IndianMedicineEntry,
} from "../data/indianMedicines";

interface MedicineNameCheckerProps {
  isBusy: boolean;
  onVerifyName: (medicineName: string) => void;
  onReset: () => void;
}

export function MedicineNameChecker({
  isBusy,
  onVerifyName,
  onReset,
}: MedicineNameCheckerProps) {
  const [query, setQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);

  const suggestions = useMemo(
    () => findLocalIndianMedicines(query, 8),
    [query]
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isBusy) return;
    setShowSuggestions(false);
    onVerifyName(trimmed);
  };

  const handleSelectSuggestion = (med: IndianMedicineEntry) => {
    setQuery(med.name);
    setShowSuggestions(false);
    onVerifyName(med.name);
  };

  const handleNewScan = () => {
    setQuery("");
    setShowSuggestions(false);
    onReset();
  };

  return (
    <div className="pt-4 border-t border-slate-200 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Check Medicine by Name or Barcode
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {TOP_300_INDIAN_MEDICINES.length} Indian medicines with GS1 barcodes · AI verification
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="relative">
        <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => {
                window.setTimeout(() => setShowSuggestions(false), 160);
              }}
              placeholder="Write medicine name or barcode (e.g. Dolo 650 or 8904091000018)"
              aria-label="Enter medicine name or barcode"
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-sky-500"
            />
          </div>
          <div className="flex items-stretch gap-2 shrink-0">
            <button
              type="submit"
              disabled={isBusy || query.trim().length < 2}
              className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isBusy ? "Checking..." : "Check Name"}
            </button>
            <button
              type="button"
              onClick={handleNewScan}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Scan
            </button>
          </div>
        </div>

        {showSuggestions && suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Matching Indian Medicines"
            className="absolute z-20 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-md max-h-60 overflow-y-auto divide-y divide-slate-100"
          >
            {suggestions.map((med) => (
              <li key={`${med.name}-${med.barcode}`}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectSuggestion(med);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {med.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {med.generic} · {med.manufacturer} · {med.barcode}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                    {med.mg}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
    </div>
  );
}
