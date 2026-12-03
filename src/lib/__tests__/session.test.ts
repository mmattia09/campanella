import { describe, expect, it } from "vitest";
import { sealValue, unsealValue } from "../session";
import { guessDeviceName, relyingParty } from "../passkeys";

describe("sealed cookie values", () => {
  it("round-trips data for the same purpose", () => {
    const v = sealValue("webauthn-auth", { challenge: "abc" }, 60);
    expect(unsealValue<{ challenge: string }>("webauthn-auth", v)?.challenge).toBe("abc");
  });

  it("refuses a value sealed for another purpose", () => {
    // A challenge cookie must never pass as a session.
    const v = sealValue("webauthn-auth", { email: "x@example.com" }, 60);
    expect(unsealValue("session", v)).toBeNull();
  });

  it("refuses tampered and expired values", () => {
    const v = sealValue("session", { email: "a@example.com" }, 60);
    const [payload, sig] = v.split(".");
    const forged = Buffer.from(JSON.stringify({ email: "b@example.com", purpose: "session", exp: Date.now() + 1e6 })).toString("base64url");
    expect(unsealValue("session", `${forged}.${sig}`)).toBeNull();
    expect(unsealValue("session", `${payload}.x${sig.slice(1)}`)).toBeNull();
    expect(unsealValue("session", sealValue("session", { email: "a@example.com" }, -1))).toBeNull();
  });
});

describe("passkeys", () => {
  it("binds to the hostname and origin of BASE_URL", () => {
    expect(relyingParty()).toMatchObject({ rpID: "campanella.example.com", origin: "https://campanella.example.com" });
  });

  it("names the device from the user agent", () => {
    expect(guessDeviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)")).toMatch(/^iPhone · /);
    expect(guessDeviceName(null)).toMatch(/^Dispositivo · /);
  });
});
