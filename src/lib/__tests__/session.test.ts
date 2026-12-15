import { describe, expect, it } from "vitest";
import { sealValue, unsealValue } from "../session";

describe("sealed cookie values", () => {
  it("round-trips data for the same purpose", () => {
    const v = sealValue("oauth-state", { state: "abc" }, 60);
    expect(unsealValue<{ state: string }>("oauth-state", v)?.state).toBe("abc");
  });

  it("refuses a value sealed for another purpose", () => {
    // Another kind of cookie must never pass as a session.
    const v = sealValue("oauth-state", { email: "x@example.com" }, 60);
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
