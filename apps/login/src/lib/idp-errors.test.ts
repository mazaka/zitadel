import { describe, expect, test } from "vitest";
import { isKnownIdpError, isProviderCancel } from "./idp-errors";

describe("isKnownIdpError", () => {
  test.each([
    ["flow_mismatch", true],
    ["missing_idp_info", true],
    ["session_mismatch", true],
    ["external_idp_taken", true],
    ["Your account is locked, call 555", false],
    ["", false],
    [undefined, false],
  ])("%s -> %s", (code, expected) => {
    expect(isKnownIdpError(code)).toBe(expected);
  });
});

describe("isProviderCancel", () => {
  test.each([
    ["access_denied", true],
    ["user_cancelled_authorize", true],
    ["flow_mismatch", false],
    ["server_error", false],
    ["", false],
    [undefined, false],
  ])("%s -> %s", (code, expected) => {
    expect(isProviderCancel(code)).toBe(expected);
  });
});
