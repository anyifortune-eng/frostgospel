import { CHANGE_GROUPS, toggleChoice, type ChangeChoices } from "../lib/changeItUp";

interface ChangePickerProps {
  choices: ChangeChoices;
  about: string;
  onChoices: (next: ChangeChoices) => void;
  onAbout: (next: string) => void;
}

/** Tap what should change. No prompt to write. */
export function ChangePicker({ choices, about, onChoices, onAbout }: ChangePickerProps) {
  return (
    <div className="space-y-3">
      {CHANGE_GROUPS.map((g) => (
        <fieldset key={g.id}>
          <legend className="mb-1.5 text-xs text-slate-300">
            {g.label}
            {g.max > 1 && <span className="text-slate-500"> (up to {g.max})</span>}
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {g.options.map((o) => {
              const on = Boolean(choices[g.id]?.includes(o));
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChoices(toggleChoice(choices, g.id, o))}
                  className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                    on ? "border-[#7DD3FC] bg-[#7DD3FC] font-semibold text-[#0A0D12]" : "border-white/[0.12] bg-[#090C11] text-slate-300 hover:border-white/30 hover:text-white"
                  }`}
                >
                  {o}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <label className="block text-xs text-slate-300">
        New words about (optional)
        <input
          value={about}
          maxLength={200}
          onChange={(e) => onAbout(e.target.value)}
          placeholder="Thanking God for my mother"
          className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-[#090C11] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/50 focus:outline-none"
        />
      </label>
    </div>
  );
}
