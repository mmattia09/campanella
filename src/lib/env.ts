import "server-only";

/** Environment, read lazily so `next build` works without secrets. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variabile d'ambiente mancante: ${name} (vedi .env.example)`);
  return v;
}

export const env = {
  get googleClientId() {
    return required("GOOGLE_CLIENT_ID");
  },
  get googleClientSecret() {
    return required("GOOGLE_CLIENT_SECRET");
  },
  get authSecret() {
    const s = required("AUTH_SECRET");
    if (s.length < 32) throw new Error("AUTH_SECRET deve essere lungo almeno 32 caratteri (openssl rand -base64 32)");
    return s;
  },
  get baseUrl() {
    return required("BASE_URL").replace(/\/+$/, "");
  },
  /** Both halves of the OAuth client are set (sign-in can't work otherwise). */
  get googleConfigured() {
    return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
  },
  get apiToken() {
    return process.env.API_TOKEN || null;
  },
  /**
   * Bearer token for scripted backups. Separate from API_TOKEN: the backup holds
   * the Google refresh token, so the Shortcut's token must not be able to fetch it.
   */
  get backupToken() {
    return process.env.BACKUP_TOKEN || null;
  },
  get secureCookies() {
    return (process.env.BASE_URL ?? "").startsWith("https://");
  },
};
