import type { ApiStatusBackground } from "@/lib/api";
import { COLOUR_KEYS, STATUS_COLOURS } from "@/lib/status/status";

export default function ColourPicker({ value, onChange, disabled }: { value: ApiStatusBackground; onChange: (value: ApiStatusBackground) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label="Background colour" className="flex flex-wrap gap-1">
      {COLOUR_KEYS.map((key) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          aria-pressed={value === key}
          aria-label={STATUS_COLOURS[key].label}
          onClick={() => onChange(key)}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed"
        >
          <span className={`h-7 w-7 rounded-full ring-offset-2 ${value === key ? "ring-2 ring-[var(--rd-ink)]" : ""}`} style={{ background: STATUS_COLOURS[key].css }} />
        </button>
      ))}
    </div>
  );
}
