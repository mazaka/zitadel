import { selectLocale, withoutEmptyMessages } from "@/lib/asncy/languages";
import { resolveLanguageSettings } from "@/lib/asncy/languages-server";
import asncyMessages from "@/lib/asncy/messages.en.json";
import { LANGUAGE_COOKIE_NAME, LANGUAGE_HEADER_NAME } from "@/lib/i18n";
import { mergeMessages } from "@/lib/server/merge-messages";
import { getServiceConfig } from "@/lib/server/service-url";
import { getHostedLoginTranslation } from "@/lib/server/zitadel";
import { JsonObject } from "@zitadel/client";
import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

export default getRequestConfig(async () => {
  const fallback = "en";
  const cookiesList = await cookies();

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  const i18nOrganization = _headers.get("x-zitadel-i18n-organization") || ""; // You may need to set this header in middleware

  const languageSettings = await resolveLanguageSettings({
    serviceConfig,
    organization: i18nOrganization || undefined,
  });
  const locale = selectLocale(
    languageSettings,
    _headers.get(LANGUAGE_HEADER_NAME),
    cookiesList?.get(LANGUAGE_COOKIE_NAME)?.value,
  );

  let translations: JsonObject | Record<string, never> = {};
  try {
    const i18nJSON = await getHostedLoginTranslation({
      serviceConfig,
      locale,
      organization: i18nOrganization,
    });

    if (i18nJSON) {
      translations = i18nJSON;
    }
  } catch (error) {
    console.warn("Error fetching custom translations:", error);
  }

  const customMessages = withoutEmptyMessages(translations);

  // Sprachen ohne eigene Datei (ko, vi) nutzen nur Custom Texts; jeder fehlende Schlüssel fällt auf
  // Englisch zurück, nie auf die Standardsprache der Community.
  let localeMessages: Record<string, unknown>;
  try {
    localeMessages = (await import(`../../locales/${locale}.json`)).default;
  } catch {
    localeMessages = {};
  }

  const fallbackMessages = (await import(`../../locales/${fallback}.json`)).default;

  return {
    locale,
    messages: mergeMessages(fallbackMessages, asncyMessages, localeMessages, customMessages) as Record<string, string>,
  };
});
