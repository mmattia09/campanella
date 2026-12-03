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
  sessione: string;
  compito: string;
};

export const DEFAULT_COLORS: ColorRoles = {
  verifica: "11",
  evento: "7",
  sessione: "2",
  compito: "5",
};

export const ROLE_LABELS: Record<keyof ColorRoles, string> = {
  verifica: "Verifiche",
  evento: "Eventi",
  sessione: "Sessioni di compiti",
  compito: "Scadenze dei compiti",
};

export function colorHex(colorId: string | null | undefined, fallback: string): string {
  return (colorId && GOOGLE_COLORS[colorId]?.hex) || fallback;
}
