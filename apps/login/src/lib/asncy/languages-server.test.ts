import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resolveLanguageSettings } from "./languages-server";

vi.mock("@/lib/server/zitadel", () => ({
  getOrganizationMetadataValue: vi.fn(),
}));

import { getOrganizationMetadataValue } from "@/lib/server/zitadel";

const serviceConfig = { baseUrl: "https://api.example.com" } as any;

describe("resolveLanguageSettings", () => {
  beforeEach(() => {
    vi.mocked(getOrganizationMetadataValue).mockReset();
    vi.stubEnv("ASNCY_LANGUAGES", "en,de,zh,ja,ko,vi");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("uses the instance list without organization context", async () => {
    await expect(resolveLanguageSettings({ serviceConfig })).resolves.toEqual({
      languages: ["en", "de", "zh", "ja", "ko", "vi"],
      defaultLanguage: "en",
    });
    expect(getOrganizationMetadataValue).not.toHaveBeenCalled();
  });

  test("uses the community list from the organization metadata", async () => {
    vi.mocked(getOrganizationMetadataValue).mockResolvedValue({ value: '{"languages":["ko","vi","en"],"default":"ko"}' });

    await expect(resolveLanguageSettings({ serviceConfig, organization: "org-1" })).resolves.toEqual({
      languages: ["ko", "vi", "en"],
      defaultLanguage: "ko",
    });
    expect(getOrganizationMetadataValue).toHaveBeenCalledWith(
      expect.objectContaining({ organization: "org-1", key: "asncy.languages" }),
    );
  });

  test.each([
    ["missing metadata", () => vi.mocked(getOrganizationMetadataValue).mockResolvedValue({})],
    ["invalid metadata", () => vi.mocked(getOrganizationMetadataValue).mockResolvedValue({ value: "{broken" })],
    ["API error", () => vi.mocked(getOrganizationMetadataValue).mockRejectedValue(new Error("permission denied"))],
  ])("falls back to the instance list on %s", async (_, arrange) => {
    arrange();
    await expect(resolveLanguageSettings({ serviceConfig, organization: "org-1" })).resolves.toEqual({
      languages: ["en", "de", "zh", "ja", "ko", "vi"],
      defaultLanguage: "en",
    });
  });
});
