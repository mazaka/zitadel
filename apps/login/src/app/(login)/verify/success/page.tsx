import { DynamicTheme } from "@/components/dynamic-theme";
import { Translated } from "@/components/translated";
import { UserAvatar } from "@/components/user-avatar";
import { VerifySuccessContinue } from "@/components/verify-success-continue";
import { getServiceConfig } from "@/lib/server/service-url";
import { loadMostRecentSession } from "@/lib/server/session";
import { getBrandingSettings } from "@/lib/server/zitadel";
import { headers } from "next/headers";

export default async function Page(props: { searchParams: Promise<any> }) {
  const searchParams = await props.searchParams;

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  // `userId` in the URL proves nothing, so the page shows nothing about that user.
  const { loginName, organization, requestId } = searchParams;

  const branding = await getBrandingSettings({ serviceConfig, organization });

  const sessionFactors = await loadMostRecentSession({ serviceConfig, sessionParams: { loginName, organization } });

  // Build continue URL to re-enter the login flow with requestId preserved
  let continueUrl: string | undefined;
  if (requestId) {
    const params = new URLSearchParams();
    if (loginName) {
      params.set("loginName", loginName);
    }
    if (organization) {
      params.set("organization", organization);
    }
    params.set("requestId", requestId);
    continueUrl = `/loginname?${params}`;
  }

  return (
    <DynamicTheme branding={branding}>
      <div className="flex flex-col space-y-4">
        <h1>
          <Translated i18nKey="successTitle" namespace="verify" />
        </h1>
        <p className="ztdl-p mb-6 block">
          <Translated i18nKey="successDescription" namespace="verify" />
        </p>

        {sessionFactors ? (
          <UserAvatar
            loginName={loginName ?? sessionFactors.factors?.user?.loginName}
            displayName={sessionFactors.factors?.user?.displayName}
            showDropdown
            searchParams={searchParams}
          ></UserAvatar>
        ) : (
          loginName && <UserAvatar loginName={loginName} showDropdown={false} />
        )}
      </div>
      <div className="w-full">{continueUrl && <VerifySuccessContinue continueUrl={continueUrl} />}</div>
    </DynamicTheme>
  );
}
