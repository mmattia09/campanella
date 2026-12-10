/** What an API token may do. Client-safe: the settings page lists these. */
export const API_SCOPES = ["inbox:write", "inbox:read", "backup"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const SCOPE_INFO: Record<ApiScope, { label: string; hint: string }> = {
  "inbox:write": { label: "Aggiungere all'inbox", hint: "POST /api/inbox: il Comando Rapido" },
  "inbox:read": { label: "Leggere l'inbox", hint: "GET /api/inbox: elenco con i link per organizzare" },
  backup: { label: "Scaricare i backup", hint: "GET /api/backup: contiene l'accesso al tuo Google Calendar" },
};

/** Known scopes only, without repeats, in API_SCOPES order. */
export function parseScopes(value: unknown): ApiScope[] {
  if (!Array.isArray(value)) return [];
  return API_SCOPES.filter((s) => value.includes(s));
}
