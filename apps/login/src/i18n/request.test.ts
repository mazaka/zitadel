import { beforeEach, describe, expect, test, vi } from "vitest";

const headerValues = new Map<string, string>();
const cookieValues = new Map<string, string>();

vi.mock("next-intl/server", () => ({ getRequestConfig: (fn: unknown) => fn }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({ get: (name: string) => headerValues.get(name) ?? null })),
  cookies: vi.fn(async () => ({
    get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined),
  })),
}));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://api.example.com" } })),
}));
vi.mock("@/lib/server/zitadel", () => ({ getHostedLoginTranslation: vi.fn() }));
vi.mock("@/lib/asncy/languages-server", () => ({ resolveLanguageSettings: vi.fn() }));

import { resolveLanguageSettings } from "@/lib/asncy/languages-server";
import { getHostedLoginTranslation } from "@/lib/server/zitadel";
import requestConfig from "./request";

type Messages = Record<string, Record<string, unknown>>;

async function run() {
  const config = await (requestConfig as unknown as () => Promise<{ locale: string; messages: Messages }>)();
  return config;
}

describe("i18n request config", () => {
  beforeEach(() => {
    headerValues.clear();
    cookieValues.clear();
    vi.mocked(getHostedLoginTranslation).mockResolvedValue(undefined);
  });

  test("vi without own texts falls back to English per key, not to the community default", async () => {
    headerValues.set("x-zitadel-i18n-organization", "org-1");
    headerValues.set("accept-language", "vi");
    vi.mocked(resolveLanguageSettings).mockResolvedValue({ languages: ["de", "vi", "en"], defaultLanguage: "de" });
    vi.mocked(getHostedLoginTranslation).mockResolvedValue({ loginname: { title: "Đăng nhập", description: "" } } as any);

    const { locale, messages } = await run();

    expect(locale).toBe("vi");
    expect(messages.loginname.title).toBe("Đăng nhập");
    const english = (await import("../../locales/en.json")).default as Messages;
    expect(messages.loginname.description).toBe(english.loginname.description);
    expect(getHostedLoginTranslation).toHaveBeenCalledWith(expect.objectContaining({ locale: "vi", organization: "org-1" }));
  });

  test("provides the English footer texts as base", async () => {
    vi.mocked(resolveLanguageSettings).mockResolvedValue({ languages: ["en"], defaultLanguage: "en" });

    const { messages } = await run();

    expect(messages.asncy.footer).toMatchObject({ imprint: "Imprint", source: "Source code" });
  });

  test("custom footer texts override the base text", async () => {
    headerValues.set("accept-language", "de");
    vi.mocked(resolveLanguageSettings).mockResolvedValue({ languages: ["de", "en"], defaultLanguage: "de" });
    vi.mocked(getHostedLoginTranslation).mockResolvedValue({ asncy: { footer: { imprint: "Impressum" } } } as any);

    const { locale, messages } = await run();

    expect(locale).toBe("de");
    expect(messages.asncy.footer).toMatchObject({ imprint: "Impressum", privacy: "Privacy policy" });
  });

  test("uses the community default for a browser language outside the list", async () => {
    headerValues.set("accept-language", "fr");
    vi.mocked(resolveLanguageSettings).mockResolvedValue({ languages: ["de", "en"], defaultLanguage: "de" });

    expect((await run()).locale).toBe("de");
  });
});
