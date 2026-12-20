import { resolveLocalizedLegalLink } from "@/lib/legal-links";
import type { LegalAndSupportSettings } from "@zitadel/proto/zitadel/settings/v2/legal_settings_pb";

export type FooterLinkKey = "imprint" | "privacy" | "tos";

export type FooterLink = {
  key: FooterLinkKey;
  href: string;
};

function safeHref(link: string | undefined): string | undefined {
  const value = link?.trim();
  // Nur http(s): die URLs kommen aus der Konfiguration, ein javascript:-Link darf nie gerendert werden.
  return value && /^https?:\/\//i.test(value) ? value : undefined;
}

/** Rechtslinks in fester Reihenfolge; nicht gesetzte fehlen ganz. Das Impressum steht in customLink. */
export function footerLinks(legal: LegalAndSupportSettings | undefined, locale: string): FooterLink[] {
  const candidates: Array<[FooterLinkKey, string | undefined]> = [
    ["imprint", legal?.customLink],
    ["privacy", legal?.privacyPolicyLink],
    ["tos", legal?.tosLink],
  ];
  return candidates.flatMap(([key, link]) => {
    const href = safeHref(resolveLocalizedLegalLink(link, locale));
    return href ? [{ key, href }] : [];
  });
}

/** Beim Image-Build gesetzt; zeigt auf den Git-Tag des laufenden Images (AGPL-3.0 § 13). */
export function sourceCodeUrl(value: string | undefined = process.env.ASNCY_SOURCE_URL): string | undefined {
  const url = value?.trim();
  return url && /^https:\/\//i.test(url) ? url : undefined;
}
