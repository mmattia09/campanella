"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { API_SCOPES } from "@/lib/api-scopes";
import { createToken, deleteToken, listTokens, MAX_TOKENS } from "@/lib/api-tokens";
import { getUser } from "@/lib/session";

type Result<T = null> = { ok: true; data: T } | { ok: false; message: string };

const NewToken = z.object({
  name: z.string().trim().min(1, "Dai un nome al token.").max(60, "Nome troppo lungo."),
  scopes: z.array(z.enum(API_SCOPES)).min(1, "Scegli almeno un permesso."),
});

/** Owner only (never an organise link): the token is shown in the result once. */
export async function createApiToken(input: { name: string; scopes: string[] }): Promise<Result<{ token: string }>> {
  if (!(await getUser())) return { ok: false, message: "Sessione scaduta: accedi di nuovo." };
  const parsed = NewToken.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Dati non validi." };
  if (listTokens().length >= MAX_TOKENS) return { ok: false, message: `Al massimo ${MAX_TOKENS} token: revocane uno.` };
  const { token } = createToken(parsed.data.name, [...new Set(parsed.data.scopes)]);
  refresh();
  return { ok: true, data: { token } };
}

export async function revokeApiToken(id: string): Promise<Result> {
  if (!(await getUser())) return { ok: false, message: "Sessione scaduta: accedi di nuovo." };
  deleteToken(String(id));
  refresh();
  return { ok: true, data: null };
}
