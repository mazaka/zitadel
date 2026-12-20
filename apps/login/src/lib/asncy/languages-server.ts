import "server-only";

import { LANGS } from "@/lib/i18n";
import { createLogger } from "@/lib/server/logger";
import { getOrganizationMetadataValue, type ServiceConfig } from "@/lib/server/zitadel";
import { instanceLanguages, LANGUAGES_METADATA_KEY, LanguageSettings, parseCommunityLanguages } from "./languages";

const logger = createLogger("asncy-languages");

/** Effektive Sprachliste der Anfrage: Community (gültiges Metadatum) oder Instanz. Wirft nie. */
export async function resolveLanguageSettings({
  serviceConfig,
  organization,
}: {
  serviceConfig: ServiceConfig;
  organization?: string;
}): Promise<LanguageSettings> {
  const instance = instanceLanguages(
    process.env.ASNCY_LANGUAGES,
    LANGS.map((lang) => lang.code),
  );
  if (!organization) {
    return instance;
  }
  try {
    const { value: raw } = await getOrganizationMetadataValue({
      serviceConfig,
      organization,
      key: LANGUAGES_METADATA_KEY,
    });
    if (raw === undefined) {
      return instance;
    }
    const community = parseCommunityLanguages(raw, instance.languages);
    if (!community) {
      logger.warn("invalid language metadata, using the instance languages", { organization });
      return instance;
    }
    return community;
  } catch (error) {
    logger.warn("could not read language metadata, using the instance languages", {
      organization,
      error: error instanceof Error ? error.message : String(error),
    });
    return instance;
  }
}
