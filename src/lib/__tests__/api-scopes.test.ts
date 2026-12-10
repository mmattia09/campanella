import { describe, expect, it } from "vitest";
import { parseScopes } from "../api-scopes";

describe("parseScopes", () => {
  it("keeps known scopes once, in canonical order", () => {
    expect(parseScopes(["backup", "inbox:write", "backup", "admin", 3])).toEqual(["inbox:write", "backup"]);
  });
  it("treats anything but an array as no scopes", () => {
    expect(parseScopes("backup")).toEqual([]);
    expect(parseScopes(null)).toEqual([]);
  });
});
