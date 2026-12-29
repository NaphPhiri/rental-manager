import { BedDouble } from "lucide-react";
import { LODGE } from "@/lib/config";
import type { UnitMapState } from "@/types/booking";

const LEGEND: { state: UnitMapState; label: string; className: string }[] = [
  { state: "available", label: "Available", className: "border-available-line bg-available text-available-ink" },
  { state: "selected", label: "Selected", className: "border-selected-line bg-selected text-selected-ink" },
  { state: "held", label: "Held", className: "border-held-line bg-held text-held-ink" },
  { state: "booked", label: "Booked", className: "border-booked-line bg-booked text-booked-ink" },
];

// Placeholder until Phase 4 adds the room map.
export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <h1 className="text-2xl font-semibold">{LODGE.name}</h1>
      <p className="mt-2 text-muted">Online booking is coming soon.</p>
      <ul className="mt-8 grid grid-cols-2 gap-3">
        {LEGEND.map(({ state, label, className }) => (
          <li key={state} className={`flex items-center gap-2 rounded-lg border-2 p-3 ${className}`}>
            <BedDouble aria-hidden className="size-5" />
            {label}
          </li>
        ))}
      </ul>
    </main>
  );
}
