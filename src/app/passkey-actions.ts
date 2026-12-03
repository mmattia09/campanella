"use server";

import { cookies, headers } from "next/headers";
import { refresh } from "next/cache";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { kvGet } from "@/lib/db";
import { env } from "@/lib/env";
import { getOAuthRow } from "@/lib/google";
import {
  countPasskeys,
  deletePasskey,
  getPasskey,
  guessDeviceName,
  listPasskeys,
  relyingParty,
  savePasskey,
  touchPasskey,
  webauthnUserId,
} from "@/lib/passkeys";
import { createSessionValue, getUser, sealValue, SESSION_COOKIE, sessionCookieOptions, unsealValue } from "@/lib/session";

type Result<T = null> = { ok: true; data: T } | { ok: false; message: string };

const CHALLENGE_COOKIE = "campanella_webauthn";
const CHALLENGE_TTL = 300; // seconds

async function setChallenge(kind: "reg" | "auth", challenge: string) {
  (await cookies()).set(CHALLENGE_COOKIE, sealValue(`webauthn-${kind}`, { challenge }, CHALLENGE_TTL), {
    httpOnly: true,
    sameSite: "strict",
    secure: env.secureCookies,
    path: "/",
    maxAge: CHALLENGE_TTL,
  });
}

/** Read and consume the pending challenge: each one is usable once. */
async function takeChallenge(kind: "reg" | "auth"): Promise<string | null> {
  const jar = await cookies();
  const data = unsealValue<{ challenge: string }>(`webauthn-${kind}`, jar.get(CHALLENGE_COOKIE)?.value);
  jar.delete(CHALLENGE_COOKIE);
  return data?.challenge ?? null;
}

function fail(e: unknown, fallback: string): { ok: false; message: string } {
  console.error("[campanella] passkey", e);
  return { ok: false, message: fallback };
}

/* ------------------------------------------------------------ registration */

export async function passkeyRegistrationOptions(): Promise<Result<PublicKeyCredentialCreationOptionsJSON>> {
  const user = await getUser();
  if (!user) return { ok: false, message: "Sessione scaduta: accedi di nuovo." };
  try {
    const { rpID, rpName } = relyingParty();
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: webauthnUserId(),
      userName: user.email,
      userDisplayName: user.name ?? getOAuthRow()?.name ?? user.email,
      attestationType: "none",
      // Already registered authenticators are refused, not duplicated.
      excludeCredentials: listPasskeys().map((p) => ({ id: p.id, transports: p.transports })),
      // Discoverable credentials: sign-in needs no email, just the passkey.
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    await setChallenge("reg", options.challenge);
    return { ok: true, data: options };
  } catch (e) {
    return fail(e, "Impossibile preparare la passkey. Controlla che BASE_URL sia l'indirizzo che stai usando.");
  }
}

export async function passkeyRegister(response: RegistrationResponseJSON): Promise<Result> {
  const user = await getUser();
  if (!user) return { ok: false, message: "Sessione scaduta: accedi di nuovo." };
  const challenge = await takeChallenge("reg");
  if (!challenge) return { ok: false, message: "Richiesta scaduta: riprova." };
  try {
    const { rpID, origin } = relyingParty();
    const v = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    if (!v.verified) return { ok: false, message: "La passkey non è stata verificata." };
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    if (getPasskey(credential.id)) return { ok: false, message: "Questa passkey è già registrata." };
    savePasskey({
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports ?? [],
      name: guessDeviceName((await headers()).get("user-agent")),
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
    });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e, "Registrazione della passkey non riuscita.");
  }
}

export async function removePasskey(id: string): Promise<Result> {
  if (!(await getUser())) return { ok: false, message: "Sessione scaduta: accedi di nuovo." };
  deletePasskey(id);
  refresh();
  return { ok: true, data: null };
}

/* ------------------------------------------------------------ sign-in */

export async function passkeyLoginOptions(): Promise<Result<PublicKeyCredentialRequestOptionsJSON>> {
  if (countPasskeys() === 0) return { ok: false, message: "Nessuna passkey registrata: accedi con Google e aggiungila dalle Impostazioni." };
  try {
    const options = await generateAuthenticationOptions({
      rpID: relyingParty().rpID,
      // Empty allow-list: the browser offers whichever passkey it has for this site.
      userVerification: "required",
    });
    await setChallenge("auth", options.challenge);
    return { ok: true, data: options };
  } catch (e) {
    return fail(e, "Impossibile avviare l'accesso con passkey.");
  }
}

export async function passkeyLogin(response: AuthenticationResponseJSON): Promise<Result> {
  const challenge = await takeChallenge("auth");
  if (!challenge) return { ok: false, message: "Richiesta scaduta: riprova." };
  const passkey = getPasskey(response.id);
  if (!passkey) return { ok: false, message: "Passkey non riconosciuta: potrebbe essere stata rimossa dalle Impostazioni." };
  const owner = kvGet<string>("owner");
  if (!owner) return { ok: false, message: "Questa istanza non ha ancora un proprietario: accedi con Google." };
  try {
    const { rpID, origin } = relyingParty();
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: { id: passkey.id, publicKey: passkey.publicKey, counter: passkey.counter, transports: passkey.transports },
      requireUserVerification: true,
    });
    if (!v.verified) return { ok: false, message: "Passkey non valida." };
    touchPasskey(passkey.id, v.authenticationInfo.newCounter);
    (await cookies()).set(SESSION_COOKIE, createSessionValue({ email: owner, name: getOAuthRow()?.name ?? undefined }), {
      ...sessionCookieOptions,
      secure: env.secureCookies,
    });
    return { ok: true, data: null };
  } catch (e) {
    return fail(e, "Accesso con passkey non riuscito.");
  }
}
