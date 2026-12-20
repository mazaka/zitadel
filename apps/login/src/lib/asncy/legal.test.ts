import { create } from "@zitadel/client";
import { LegalAndSupportSettingsSchema } from "@zitadel/proto/zitadel/settings/v2/legal_settings_pb";
import { describe, expect, test } from "vitest";
import { footerLinks, sourceCodeUrl } from "./legal";

describe("footerLinks", () => {
  test("returns imprint, privacy and terms in this order with {{.Lang}} replaced", () => {
    const legal = create(LegalAndSupportSettingsSchema, {
      customLink: "https://example.org/{{.Lang}}/imprint",
      privacyPolicyLink: "https://example.org/{{.Lang}}/privacy",
      tosLink: "https://example.org/{{.Lang}}/terms",
      docsLink: "https://zitadel.com/docs",
      helpLink: "https://example.org/help",
    });
    expect(footerLinks(legal, "vi")).toEqual([
      { key: "imprint", href: "https://example.org/vi/imprint" },
      { key: "privacy", href: "https://example.org/vi/privacy" },
      { key: "tos", href: "https://example.org/vi/terms" },
    ]);
  });

  test("omits links without URL instead of rendering an empty element", () => {
    const legal = create(LegalAndSupportSettingsSchema, { privacyPolicyLink: "https://example.org/privacy", tosLink: " " });
    expect(footerLinks(legal, "en")).toEqual([{ key: "privacy", href: "https://example.org/privacy" }]);
  });

  test("never renders non-http links", () => {
    const legal = create(LegalAndSupportSettingsSchema, { customLink: "javascript:alert(1)" });
    expect(footerLinks(legal, "en")).toEqual([]);
  });

  test("works without settings", () => {
    expect(footerLinks(undefined, "en")).toEqual([]);
  });
});

describe("sourceCodeUrl", () => {
  test("accepts the https URL baked into the image", () => {
    expect(sourceCodeUrl("https://github.com/owner/zitadel/tree/v4.22.1-asncy.1")).toBe(
      "https://github.com/owner/zitadel/tree/v4.22.1-asncy.1",
    );
  });

  test("ignores missing or non-https values", () => {
    expect(sourceCodeUrl(undefined)).toBeUndefined();
    expect(sourceCodeUrl("")).toBeUndefined();
    expect(sourceCodeUrl("http://example.org")).toBeUndefined();
  });
});
