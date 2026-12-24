"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ChevronDown, Copy, Plus, Sparkles, Trash2 } from "lucide-react";
import { chooseCalendar, disconnectGoogle, proposeSchedule, saveColors, saveSchedule } from "@/app/actions";
import { GOOGLE_COLORS, ROLE_LABELS, textOn, type ColorRoles } from "@/lib/colors";
import { entryOf, exitOf, validateDay, type Schedule } from "@/lib/schedule";
import { fromMinutes, toMinutes, WEEKDAYS } from "@/lib/time";
import { FormBar } from "./form-bar";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";

export function CalendarList({ calendars, current }: { calendars: { id: string; name: string; color: string | null; primary: boolean }[]; current?: string }) {
  const router = useRouter();
  const { pending, error, reconnect, exec } = useAction();
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="card divide-y divide-border">
        {calendars.map((c) => (
          <button
            key={c.id}
            disabled={pending}
            onClick={() => {
              setPicked(c.id);
              exec(() => chooseCalendar(c.id), () => router.push("/impostazioni/orario?primo=1"));
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2 hover:bg-surface-2"
          >
            <span className="size-3.5 shrink-0 rounded-full" style={{ background: c.color ?? "#999" }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.name}</span>
              {c.primary && <span className="text-[13px] text-muted">calendario principale</span>}
            </span>
            {pending && picked === c.id ? <Spinner /> : current === c.id ? <Check className="size-5 text-accent" /> : null}
          </button>
        ))}
      </div>
      <ErrorNote error={error} reconnect={reconnect} />
    </div>
  );
}

export function ScheduleEditor({ initial, first }: { initial: Schedule; first?: boolean }) {
  const router = useRouter();
  const { pending, error, reconnect, exec } = useAction();
  const proposal = useAction();
  const [s, setS] = useState<Schedule>(initial);
  const [saved, setSaved] = useState(false);
  /** The day being changed: the others are a line each. */
  const [open, setOpen] = useState<number | null>(null);

  const update = (i: number, fn: (d: Schedule[number]) => Schedule[number]) => {
    setSaved(false);
    setS((cur) => cur.map((d, k) => (k === i ? fn(d) : d)));
  };

  function addPeriod(i: number) {
    update(i, (d) => {
      const last = d.periods.at(-1);
      const start = last ? last.end : "08:00";
      return { ...d, periods: [...d.periods, { start, end: fromMinutes(toMinutes(start) + 60) }] };
    });
  }

  function copyToWeekdays(i: number) {
    setSaved(false);
    setS((cur) => cur.map((d, k) => (k < 5 && k !== i ? { ...cur[i], periods: cur[i].periods.map((p) => ({ ...p })) } : d)));
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-2 p-4">
        <p className="text-sm text-muted">Posso proporre l&apos;orario leggendo le lezioni delle ultime quattro settimane dal calendario. Potrai sempre correggerlo.</p>
        <button
          className="btn-secondary w-full"
          disabled={proposal.pending}
          onClick={() => proposal.exec(() => proposeSchedule(), (p) => { setS(p); setSaved(false); })}
        >
          {proposal.pending ? <Spinner /> : <Sparkles className="size-4" />} Proponi dal calendario
        </button>
        <ErrorNote error={proposal.error} reconnect={proposal.reconnect} />
      </div>

      <div className="card divide-y divide-border overflow-hidden">
      {s.map((d, i) => {
        const errors = d.enabled ? validateDay(d) : [];
        const on = open === i;
        return (
          <section key={i}>
            <div className="flex items-center gap-2 pr-4">
              <button
                type="button"
                aria-expanded={on}
                disabled={!d.enabled}
                onClick={() => setOpen(on ? null : i)}
                className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors enabled:hover:bg-surface-2 enabled:active:bg-surface-2"
              >
                <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${on && d.enabled ? "rotate-180" : ""} ${d.enabled ? "" : "invisible"}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block font-semibold first-letter:uppercase ${d.enabled ? "" : "text-muted"}`}>{WEEKDAYS[i]}</span>
                  <span className={`block truncate text-[13px] ${errors.length ? "text-danger" : "text-muted"}`}>
                    {!d.enabled ? "niente scuola" : errors.length ? "da correggere" : d.periods.length ? `${entryOf(d)}–${exitOf(d)} · ${d.periods.length} ore` : "nessuna ora"}
                  </span>
                </span>
              </button>
              <label className="flex items-center gap-2 py-3 text-sm text-muted">
                Scuola
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--accent)]"
                  checked={d.enabled}
                  onChange={(e) => {
                    update(i, (x) => ({ ...x, enabled: e.target.checked }));
                    // A day just switched on without hours needs some.
                    if (e.target.checked && !d.periods.length) setOpen(i);
                  }}
                />
              </label>
            </div>
            {d.enabled && on && (
              <div className="animate-[rise_200ms_ease-out] space-y-2 px-4 pb-4 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    <span className="label">Ingresso</span>
                    <input type="time" className="input py-2" value={d.entry ?? d.periods[0]?.start ?? ""} onChange={(e) => update(i, (x) => ({ ...x, entry: e.target.value || undefined }))} />
                  </label>
                  <label>
                    <span className="label">Uscita</span>
                    <input type="time" className="input py-2" value={d.exit ?? d.periods.at(-1)?.end ?? ""} onChange={(e) => update(i, (x) => ({ ...x, exit: e.target.value || undefined }))} />
                  </label>
                </div>
                {d.periods.map((p, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <span className="w-8 shrink-0 text-sm font-bold">{k + 1}ª</span>
                    <input type="time" className="input py-2" value={p.start} aria-label={`Inizio ${k + 1}ª ora`} onChange={(e) => update(i, (x) => ({ ...x, periods: x.periods.map((q, j) => (j === k ? { ...q, start: e.target.value } : q)) }))} />
                    <span className="text-muted">–</span>
                    <input type="time" className="input py-2" value={p.end} aria-label={`Fine ${k + 1}ª ora`} onChange={(e) => update(i, (x) => ({ ...x, periods: x.periods.map((q, j) => (j === k ? { ...q, end: e.target.value } : q)) }))} />
                    <button aria-label="Togli ora" className="shrink-0 p-1.5 text-muted" onClick={() => update(i, (x) => ({ ...x, periods: x.periods.filter((_, j) => j !== k) }))}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
                {errors.map((e) => (
                  <p key={e} className="text-sm text-danger">
                    {e}
                  </p>
                ))}
                <div className="flex gap-2 pt-1">
                  <button className="btn-secondary flex-1 py-2 text-sm" onClick={() => addPeriod(i)} disabled={d.periods.length >= 15}>
                    <Plus className="size-4" /> Ora
                  </button>
                  {i < 5 && (
                    <button className="btn-ghost flex-1 py-2 text-sm" onClick={() => copyToWeekdays(i)}>
                      <Copy className="size-4" /> Copia lun–ven
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })}

      </div>

      <FormBar
        label={saved ? "Salvato" : first ? "Salva e inizia" : "Salva orario"}
        icon={saved ? <Check className="size-4" /> : null}
        pending={pending}
        error={error}
        reconnect={reconnect}
        onClick={() =>
          exec(() => saveSchedule(s), () => {
            setSaved(true);
            if (first) router.push("/");
          })
        }
      />
    </div>
  );
}

export function ColorSettings({ initial }: { initial: ColorRoles }) {
  const { pending, error, exec } = useAction();
  const [c, setC] = useState(initial);
  return (
    <div className="space-y-4">
      {(Object.keys(ROLE_LABELS) as (keyof ColorRoles)[]).map((role) => (
        <div key={role}>
          <span className="label">{ROLE_LABELS[role]}</span>
          <div className="flex flex-wrap gap-2">
            {Object.entries(GOOGLE_COLORS).map(([id, { name, hex }]) => (
              <button
                key={id}
                aria-label={name}
                title={name}
                disabled={pending}
                onClick={() => {
                  const next = { ...c, [role]: id };
                  setC(next);
                  exec(() => saveColors(next));
                }}
                className={`flex size-8 items-center justify-center rounded-full ${c[role] === id ? "ring-2 ring-text ring-offset-2 ring-offset-surface" : ""}`}
                style={{ background: hex }}
              >
                {c[role] === id && <Check className="size-4" style={{ color: textOn(hex) }} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="text-xs text-muted">Vale per i nuovi eventi creati da Campanella.</p>
      <ErrorNote error={error} />
    </div>
  );
}

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="flex w-full items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-left font-mono text-[13px]"
      onClick={() => {
        navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <span className="min-w-0 flex-1 truncate">{value}</span>
      {copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4 text-muted" />}
    </button>
  );
}

export function DisconnectButton() {
  const router = useRouter();
  const { pending, error, exec } = useAction();
  return (
    <>
      <button
        className="btn-danger w-full"
        disabled={pending}
        onClick={() => confirm("Scollegare Google? Campanella smetterà di leggere e scrivere il calendario finché non lo ricolleghi.") && exec(() => disconnectGoogle(), () => router.refresh())}
      >
        {pending && <Spinner />} Scollega Google
      </button>
      <ErrorNote error={error} />
    </>
  );
}
