import { describe, expect, test } from "vitest";
import { isProviderCancel } from "./idp-errors";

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
