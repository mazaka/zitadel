import { footerLinks, sourceCodeUrl } from "@/lib/asncy/legal";
import { getServiceConfig } from "@/lib/server/service-url";
import { getLegalAndSupportSettings } from "@/lib/server/zitadel";
import type { LegalAndSupportSettings } from "@zitadel/proto/zitadel/settings/v2/legal_settings_pb";
import { getLocale, getTranslations } from "next-intl/server";
import { headers } from "next/headers";

const linkClassName =
  "text-text-light-500 dark:text-text-dark-500 underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-light-500 dark:focus-visible:ring-primary-dark-500 rounded-sm";

export async function AsncyFooter() {
  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);
  const organization = _headers.get("x-zitadel-i18n-organization") || undefined;
  const locale = await getLocale();
  const t = await getTranslations("asncy.footer");

  let legal: LegalAndSupportSettings | undefined;
  try {
    legal = await getLegalAndSupportSettings({ serviceConfig, organization });
  } catch (error) {
    // Logger is server-only and forbidden under src/components (lint rule); console reaches the same stdout.
    console.warn("could not load legal settings for the footer", {
      organization,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  const links: Array<{ key: string; href: string }> = footerLinks(legal, locale);
  const source = sourceCodeUrl();
  if (source) {
    links.push({ key: "source", href: source });
  }
  if (!links.length) {
    return null;
  }

  return (
    <footer className="mx-auto max-w-[440px] px-4 pb-4 md:max-w-full md:px-8" data-testid="asncy-footer">
      <nav aria-label={t("label")}>
        <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
          {links.map((link) => (
            <li key={link.key}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClassName}
                data-testid={`asncy-footer-${link.key}`}
              >
                {t(link.key)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
