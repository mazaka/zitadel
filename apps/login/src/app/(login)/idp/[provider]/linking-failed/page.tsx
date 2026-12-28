import { Button } from "@/components/button";
import { DynamicTheme } from "@/components/dynamic-theme";
import { Translated } from "@/components/translated";
import { buildPostErrorBackUrl } from "@/lib/client-utils";
import { getServiceConfig } from "@/lib/server/service-url";
import { getBrandingSettings } from "@/lib/server/zitadel";
import { headers } from "next/headers";
import Link from "next/link";

/**
 * Linking failed page - shown when IDP linking fails
 */
export default async function LinkingFailedPage(props: {
  searchParams: Promise<Record<string | number | symbol, string | undefined>>;
  params: Promise<{ provider: string }>;
}) {
  const searchParams = await props.searchParams;
  const { organization } = searchParams;
  const backUrl = buildPostErrorBackUrl(searchParams);

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  const branding = await getBrandingSettings({ serviceConfig, organization });

  return (
    <DynamicTheme branding={branding}>
      <div className="flex flex-col space-y-4">
        <h1>
          <Translated i18nKey="title" namespace="idp" />
        </h1>
        <p className="ztdl-p text-center">
          <Translated i18nKey="errors.linkingFailed" namespace="idp" />
        </p>
      </div>

      {backUrl && (
        <Link href={backUrl}>
          <Button className="mt-4 w-full">
            <Translated i18nKey="back" namespace="common" />
          </Button>
        </Link>
      )}
    </DynamicTheme>
  );
}
