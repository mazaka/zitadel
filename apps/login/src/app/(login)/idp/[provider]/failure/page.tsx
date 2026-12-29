import { Alert, AlertType } from "@/components/alert";
import { Button } from "@/components/button";
import { DynamicTheme } from "@/components/dynamic-theme";
import { Translated } from "@/components/translated";
import { buildPostErrorBackUrl } from "@/lib/client-utils";
import { ACCOUNT_UNVERIFIED_ERROR, IDP_CANCELLED_NOTICE, isProviderCancel } from "@/lib/idp-errors";
import { getServiceConfig } from "@/lib/server/service-url";
import { getBrandingSettings } from "@/lib/server/zitadel";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

export default async function Page(props: {
  searchParams: Promise<Record<string | number | symbol, string | undefined>>;
  params: Promise<{ provider: string }>;
}) {
  const searchParams = await props.searchParams;

  // A `userId` in the URL proves nothing, so the page shows nothing about that user.
  const { organization, error } = searchParams;

  const backUrl = buildPostErrorBackUrl(searchParams);

  // a cancel at the provider is not an error: back to the login, keeping the app sign-in (requestId)
  if (backUrl && isProviderCancel(error)) {
    redirect(`${backUrl}${backUrl.includes("?") ? "&" : "?"}notice=${IDP_CANCELLED_NOTICE}`);
  }

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  const branding = await getBrandingSettings({ serviceConfig, organization });

  return (
    <DynamicTheme branding={branding}>
      <div className="flex flex-col space-y-4">
        <h1>
          <Translated i18nKey="loginError.title" namespace="idp" />
        </h1>
      </div>

      <div className="w-full">
        <Alert type={AlertType.ALERT}>
          {error === ACCOUNT_UNVERIFIED_ERROR ? (
            <Translated i18nKey="idp.accountUnverified" namespace="asncy" />
          ) : (
            <Translated i18nKey="loginError.description" namespace="idp" />
          )}
        </Alert>

        {backUrl && (
          <Link href={backUrl}>
            <Button className="mt-4 w-full">
              <Translated i18nKey="back" namespace="common" />
            </Button>
          </Link>
        )}
      </div>
    </DynamicTheme>
  );
}
