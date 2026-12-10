import type { CalEvent } from "./event-model";

/** Google Calendar's event palette (`colorId` 1–11) with its Italian names. */
export const GOOGLE_COLORS: Record<string, { name: string; hex: string }> = {
  "1": { name: "Lavanda", hex: "#7986cb" },
  "2": { name: "Salvia", hex: "#33b679" },
  "3": { name: "Vinaccia", hex: "#8e24aa" },
  "4": { name: "Fenicottero", hex: "#e67c73" },
  "5": { name: "Banana", hex: "#f6bf26" },
  "6": { name: "Mandarino", hex: "#f4511e" },
  "7": { name: "Pavone", hex: "#039be5" },
  "8": { name: "Grafite", hex: "#616161" },
  "9": { name: "Mirtillo", hex: "#3f51b5" },
  "10": { name: "Basilico", hex: "#0b8043" },
  "11": { name: "Pomodoro", hex: "#d50000" },
};

export type ColorRoles = {
  verifica: string;
  evento: string;
  supplenza: string;
  sessione: string;
  compito: string;
};

export const DEFAULT_COLORS: ColorRoles = {
  verifica: "11",
  evento: "3",
  supplenza: "5",
  sessione: "2",
  compito: "6",
};

export const ROLE_LABELS: Record<keyof ColorRoles, string> = {
  verifica: "Verifiche",
  evento: "Eventi",
  supplenza: "Supplenze",
  sessione: "Sessioni di compiti",
  compito: "Scadenze dei compiti",
};

const DARK_TEXT = "#1c1c1a";

/** WCAG relative luminance of "#rrggbb". */
export function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Readable text colour on a filled event: white or near-black, whichever
 * contrasts more (dark on Banana, Salvia or Pavone; white on Pomodoro).
 */
export function textOn(hex: string): string {
  const l = luminance(hex);
  if (l === null) return "#fff";
  const dark = luminance(DARK_TEXT)!;
  return (l + 0.05) / (dark + 0.05) > 1.05 / (l + 0.05) ? DARK_TEXT : "#fff";
}

export function colorHex(colorId: string | null | undefined, fallback: string): string {
  return (colorId && GOOGLE_COLORS[colorId]?.hex) || fallback;
}

const KIND_FALLBACK: Record<string, string> = {
  verifica: "#d50000",
  evento: "#8e24aa",
  sessione: "#33b679",
  blocco: "#33b679",
  compito: "#f4511e",
  pausa: "#9e9e9e",
  supplenza: "#f6bf26",
};

/**
 * Colour of an event: its own, else one by kind, else the calendar's. Plain
 * module (not "use client") so server pages can call it too.
 */
export function eventColor(e: CalEvent, calendarColor: string): string {
  return colorHex(e.colorId, KIND_FALLBACK[e.kind] ?? calendarColor);
}
