import { describe, expect, test } from "vitest";
import {
  instanceLanguages,
  parseAcceptLanguage,
  parseCommunityLanguages,
  selectLocale,
  withoutEmptyMessages,
} from "./languages";

const ALL = ["en", "de", "zh", "ja", "ko", "vi"];

describe("instanceLanguages", () => {
  test("uses ASNCY_LANGUAGES, first entry is the fallback", () => {
    expect(instanceLanguages("en, de,zh,ja,ko,vi", ALL)).toEqual({ languages: ALL, defaultLanguage: "en" });
  });

  test("falls back to all known languages with English when unset", () => {
    expect(instanceLanguages(undefined, ["de", "en", "fr"])).toEqual({
      languages: ["de", "en", "fr"],
      defaultLanguage: "en",
    });
    expect(instanceLanguages(" , ", ["de", "en"]).defaultLanguage).toBe("en");
  });

  test.each([
    ["typo", "en,de,k,vi"],
    ["locale instead of language", "en,en_US"],
    ["space in the code", "en,pt BR"],
    ["unknown language", "en,fr"],
  ])("drops codes the login does not know (%s)", (_, value) => {
    expect(instanceLanguages(value, ALL).languages).not.toContain("fr");
    expect(instanceLanguages(value, ALL).languages.every((code) => ALL.includes(code))).toBe(true);
    expect(instanceLanguages(value, ALL).defaultLanguage).toBe("en");
  });

  test("falls back to the known languages when no configured code is known", () => {
    expect(instanceLanguages("xx,yy", ["de", "en"])).toEqual({ languages: ["de", "en"], defaultLanguage: "en" });
  });

  test("the first known code becomes the default", () => {
    expect(instanceLanguages("xx,de,en", ALL)).toEqual({ languages: ["de", "en"], defaultLanguage: "de" });
  });
});

describe("parseCommunityLanguages", () => {
  test("accepts a valid list with its default", () => {
    expect(parseCommunityLanguages('{"languages":["de","en"],"default":"de"}', ALL)).toEqual({
      languages: ["de", "en"],
      defaultLanguage: "de",
    });
  });

  test.each([
    ["empty", ""],
    ["no JSON", "de,en"],
    ["array", '["de"]'],
    ["empty list", '{"languages":[],"default":"de"}'],
    ["default not in list", '{"languages":["de","en"],"default":"ja"}'],
    ["unknown language", '{"languages":["de","fr"],"default":"de"}'],
    ["duplicates", '{"languages":["de","de"],"default":"de"}'],
    ["non-string entry", '{"languages":["de",1],"default":"de"}'],
    ["missing default", '{"languages":["de"]}'],
  ])("rejects %s", (_, raw) => {
    expect(parseCommunityLanguages(raw, ALL)).toBeUndefined();
  });
});

describe("parseAcceptLanguage", () => {
  test("orders by q and keeps the header order for equal q", () => {
    expect(parseAcceptLanguage("fr, en;q=0.9, de;q=0.95")).toEqual(["fr", "de", "en"]);
  });

  test("maps region variants to the primary subtag and drops q=0 and *", () => {
    expect(parseAcceptLanguage("zh-CN,zh;q=0.9,*;q=0.5,ja;q=0")).toEqual(["zh"]);
  });

  test("handles missing headers", () => {
    expect(parseAcceptLanguage(undefined)).toEqual([]);
    expect(parseAcceptLanguage("")).toEqual([]);
  });
});

describe("selectLocale", () => {
  const community = { languages: ["de", "en"], defaultLanguage: "de" };

  test("takes the first browser language the community offers", () => {
    expect(selectLocale(community, "fr, en;q=0.9", undefined)).toBe("en");
  });

  test("falls back to the community default for languages it does not offer", () => {
    expect(selectLocale(community, "ja", undefined)).toBe("de");
    expect(selectLocale(community, "fr", undefined)).toBe("de");
    expect(selectLocale(community, null, undefined)).toBe("de");
  });

  test("offers ko and vi when the list contains them", () => {
    const list = { languages: ["ko", "vi", "en"], defaultLanguage: "ko" };
    expect(selectLocale(list, "vi", undefined)).toBe("vi");
    expect(selectLocale(list, "ko-KR", undefined)).toBe("ko");
  });

  test("honours the switcher cookie only inside the list", () => {
    expect(selectLocale(community, "de", "en")).toBe("en");
    expect(selectLocale(community, "de", "fr")).toBe("de");
  });

  test("never shows a language outside the instance list", () => {
    const instance = { languages: ALL, defaultLanguage: "en" };
    expect(selectLocale(instance, "es", undefined)).toBe("en");
    expect(selectLocale(instance, "vi", undefined)).toBe("vi");
  });
});

describe("withoutEmptyMessages", () => {
  test("drops empty and whitespace texts recursively", () => {
    expect(withoutEmptyMessages({ a: "", b: " ", c: "x", d: { e: "", f: "y" } })).toEqual({ c: "x", d: { f: "y" } });
  });
});
