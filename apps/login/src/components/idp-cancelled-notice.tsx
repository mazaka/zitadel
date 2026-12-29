import { IDP_CANCELLED_NOTICE } from "@/lib/idp-errors";
import { Alert, AlertType } from "./alert";
import { Translated } from "./translated";

/** `notice` comes from the URL, so only the known value shows a text. */
export function IdpCancelledNotice({ notice }: { notice?: string }) {
  if (notice !== IDP_CANCELLED_NOTICE) return null;

  return (
    <div className="py-4">
      <Alert type={AlertType.INFO}>
        <Translated i18nKey="idp.cancelled" namespace="asncy" />
      </Alert>
    </div>
  );
}
