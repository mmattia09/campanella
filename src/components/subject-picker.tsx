"use client";

import { SubjectTag } from "./ui";

/** A subject: one tap on those seen in the calendar, or typed. */
export function SubjectPicker({ value, onChange, subjects }: { value: string; onChange: (s: string) => void; subjects: string[] }) {
  return (
    <div>
      {subjects.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {subjects.map((s) => {
            const on = s.toLowerCase() === value.trim().toLowerCase();
            return (
              <button
                type="button"
                key={s}
                onClick={() => onChange(on ? "" : s)}
                aria-pressed={on}
                className={`flex max-w-full rounded-md transition active:scale-95 ${on ? "ring-2 ring-accent ring-offset-1 ring-offset-surface" : "opacity-80 hover:opacity-100"}`}
              >
                <SubjectTag subject={s} />
              </button>
            );
          })}
        </div>
      )}
      <input
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={subjects.length ? "o scrivi un'altra materia" : "Materia, es. matematica"}
        aria-label="Materia"
        autoCapitalize="none"
      />
    </div>
  );
}
