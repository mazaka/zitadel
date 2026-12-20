import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AsncyFooter } from "./asncy-footer";

const headerValues = new Map<string, string>();

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({ get: (name: string) => headerValues.get(name) ?? null })),
}));

vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(async () => "de"),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));

vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://api.example.com" } })),
}));

vi.mock("@/lib/server/zitadel", () => ({
  getLegalAndSupportSettings: vi.fn(),
}));

import { getLegalAndSupportSettings } from "@/lib/server/zitadel";

describe("AsncyFooter", () => {
  beforeEach(() => {
    headerValues.clear();
    vi.mocked(getLegalAndSupportSettings).mockReset();
    vi.stubEnv("ASNCY_SOURCE_URL", "https://github.com/owner/zitadel/tree/v4.22.1-asncy.1");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  test("renders the legal links of the organization and the source link in a new tab", async () => {
    headerValues.set("x-zitadel-i18n-organization", "org-1");
    vi.mocked(getLegalAndSupportSettings).mockResolvedValue({
      customLink: "https://example.org/{{.Lang}}/impressum",
      privacyPolicyLink: "https://example.org/{{.Lang}}/datenschutz",
      tosLink: "https://example.org/{{.Lang}}/agb",
    } as any);

    const { getByTestId, getByRole } = render((await AsncyFooter())!);

    expect(getLegalAndSupportSettings).toHaveBeenCalledWith(expect.objectContaining({ organization: "org-1" }));
    expect(getByRole("navigation").getAttribute("aria-label")).toBe("t:label");
    expect(getByTestId("asncy-footer-imprint").getAttribute("href")).toBe("https://example.org/de/impressum");
    expect(getByTestId("asncy-footer-privacy").textContent).toBe("t:privacy");
    expect(getByTestId("asncy-footer-tos").getAttribute("href")).toBe("https://example.org/de/agb");
    const source = getByTestId("asncy-footer-source");
    expect(source.getAttribute("href")).toBe("https://github.com/owner/zitadel/tree/v4.22.1-asncy.1");
    for (const link of [source, getByTestId("asncy-footer-imprint")]) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  test("keeps the source link when legal settings cannot be loaded", async () => {
    vi.mocked(getLegalAndSupportSettings).mockRejectedValue(new Error("unavailable"));

    const { queryByTestId, getByTestId } = render((await AsncyFooter())!);

    expect(queryByTestId("asncy-footer-imprint")).toBeNull();
    expect(getByTestId("asncy-footer-source")).toBeTruthy();
  });

  test("renders nothing without any link", async () => {
    vi.stubEnv("ASNCY_SOURCE_URL", "");
    vi.mocked(getLegalAndSupportSettings).mockResolvedValue(undefined);

    expect(await AsncyFooter()).toBeNull();
  });
});
