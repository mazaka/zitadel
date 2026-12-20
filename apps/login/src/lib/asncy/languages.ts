// Sprachauswahl des Logins: Liste und Standardsprache je Organisation (Org-Metadatum), sonst aus
// ASNCY_LANGUAGES. Reine Funktionen ohne Netzwerk; das Laden steht in languages-server.ts.

export const LANGUAGES_METADATA_KEY = "asncy.languages";
export const FALLBACK_LANGUAGE = "en";

export type LanguageSettings = {
  languages: string[];
  defaultLanguage: string;
};

function normalizeCode(code: string): string {
  return code.trim().toLowerCase();
}

/**
 * Instanzweite Liste aus `ASNCY_LANGUAGES` ("en,de,…", erstes Element = Rückfall), begrenzt auf die
 * Sprachen, die der Login kennt. Ohne Variable (oder ohne gültigen Eintrag) alle bekannten Sprachen.
 */
export function instanceLanguages(value: string | undefined, known: string[]): LanguageSettings {
  const languages = Array.from(new Set(known.map(normalizeCode)));
  // Unbekannte Codes fliegen raus: getLanguage() wirft für ungültige Sprach-Tags (Intl.DisplayNames),
  // und zwar im Root-Layout, also auf jeder Login-Seite.
  const configured = Array.from(new Set((value ?? "").split(",").map(normalizeCode).filter(Boolean))).filter((code) =>
    languages.includes(code),
  );
  if (configured.length) {
    return { languages: configured, defaultLanguage: configured[0] };
  }
  return {
    languages,
    defaultLanguage: languages.includes(FALLBACK_LANGUAGE) ? FALLBACK_LANGUAGE : (languages[0] ?? FALLBACK_LANGUAGE),
  };
}

/**
 * Wert des Org-Metadatums `asncy.languages`: `{"languages":["de","en"],"default":"de"}`.
 * Liefert undefined bei jedem ungültigen Wert, damit der Aufrufer auf die Instanz-Liste zurückfällt.
 */
export function parseCommunityLanguages(raw: string | undefined, allowed: string[]): LanguageSettings | undefined {
  if (!raw) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return undefined;
  }
  const { languages, default: defaultLanguage } = parsed as { languages?: unknown; default?: unknown };
  if (!Array.isArray(languages) || !languages.length || typeof defaultLanguage !== "string") {
    return undefined;
  }
  if (!languages.every((code) => typeof code === "string")) {
    return undefined;
  }
  const codes = (languages as string[]).map(normalizeCode);
  const fallback = normalizeCode(defaultLanguage);
  const valid =
    new Set(codes).size === codes.length && codes.every((code) => allowed.includes(code)) && codes.includes(fallback);
  return valid ? { languages: codes, defaultLanguage: fallback } : undefined;
}

/** Alle Einträge eines Accept-Language-Headers nach Präferenz (q absteigend), als Primär-Subtag. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) {
    return [];
  }
  const entries = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const q = qParam ? Number(qParam.slice(2)) : 1;
      return { code: normalizeCode(tag.split("-")[0] ?? ""), q, index };
    })
    .filter((entry) => entry.code && entry.code !== "*" && Number.isFinite(entry.q) && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return Array.from(new Set(entries.map((entry) => entry.code)));
}

/** Cookie (Sprachumschalter) vor Browser-Präferenz vor Standardsprache; nie außerhalb der Liste. */
export function selectLocale(
  settings: LanguageSettings,
  acceptLanguage: string | null | undefined,
  cookie: string | undefined,
): string {
  const cookieCode = cookie ? normalizeCode(cookie) : undefined;
  if (cookieCode && settings.languages.includes(cookieCode)) {
    return cookieCode;
  }
  return parseAcceptLanguage(acceptLanguage).find((code) => settings.languages.includes(code)) ?? settings.defaultLanguage;
}

/** Entfernt leere Texte aus Custom Texts, damit der englische Basistext stehen bleibt. */
export function withoutEmptyMessages(messages: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") {
      if (value.trim() !== "") {
        result[key] = value;
      }
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = withoutEmptyMessages(value as Record<string, unknown>);
    } else if (value !== null && value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}
