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
    expect(instanceLanguages("en, de,zh,ja,ko,vi", ["en", "fr"])).toEqual({ languages: ALL, defaultLanguage: "en" });
  });

  test("falls back to all known languages with English when unset", () => {
    expect(instanceLanguages(undefined, ["de", "en", "fr"])).toEqual({
      languages: ["de", "en", "fr"],
      defaultLanguage: "en",
    });
    expect(instanceLanguages(" , ", ["de", "en"]).defaultLanguage).toBe("en");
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
