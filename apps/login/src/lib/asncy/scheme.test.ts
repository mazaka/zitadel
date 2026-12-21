import { describe, expect, test } from "vitest";
import { publicScheme } from "./scheme";

describe("publicScheme", () => {
  test.each([
    ["https", "auth.localhost", "https"],
    ["http", "auth.example.com", "http"],
    ["HTTPS", "auth.localhost", "https"],
    [" https , http ", "auth.localhost", "https"],
  ])("uses the forwarded proto %s", (forwarded, host, expected) => {
    expect(publicScheme(forwarded, host)).toBe(expected);
  });

  test.each([
    [undefined, "auth.example.com", "https"],
    [null, "auth.example.com", "https"],
    ["", "auth.example.com", "https"],
    ["ftp", "auth.example.com", "https"],
    [undefined, "localhost:3000", "http"],
    [undefined, "LOCALHOST", "http"],
    [undefined, "auth.localhost:3000", "http"],
    [undefined, "mylocalhost.example.com", "https"],
  ])("falls back to the host rule (%s, %s)", (forwarded, host, expected) => {
    expect(publicScheme(forwarded, host)).toBe(expected);
  });
});
