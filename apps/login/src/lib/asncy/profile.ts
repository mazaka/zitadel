import { create } from "@zitadel/client";
import { SetHumanProfile, SetHumanProfileSchema } from "@zitadel/proto/zitadel/user/v2/user_pb";
import type {
  AddHumanUserRequest,
  CreateUserRequest,
  UpdateHumanUserRequest,
  UpdateUserRequest,
} from "@zitadel/proto/zitadel/user/v2/user_service_pb";

// Zitadel verlangt Vor- und Nachname (1–200 Zeichen). Ein fester, nicht personenbezogener Wert
// erfüllt das, ohne Namen zu speichern; displayName fest, sonst bildet Zitadel "- -".
export const NAME_PLACEHOLDER = "-";

/** Profil ohne Namen: nur der Platzhalter und die bevorzugte Sprache bleiben. */
export function placeholderProfile(source?: Pick<SetHumanProfile, "preferredLanguage">): SetHumanProfile {
  return create(SetHumanProfileSchema, {
    givenName: NAME_PLACEHOLDER,
    familyName: NAME_PLACEHOLDER,
    displayName: NAME_PLACEHOLDER,
    nickName: "",
    preferredLanguage: source?.preferredLanguage || undefined,
  });
}

export function addHumanUserWithPlaceholder(request: AddHumanUserRequest): AddHumanUserRequest {
  return { ...request, profile: placeholderProfile(request.profile) };
}

export function createUserWithPlaceholder(request: CreateUserRequest): CreateUserRequest {
  if (request.userType.case !== "human") {
    return request;
  }
  const human = request.userType.value;
  return { ...request, userType: { case: "human", value: { ...human, profile: placeholderProfile(human.profile) } } };
}

/** Entfernt Namen (und Geschlecht) aus Updates; undefined lässt das Feld in Zitadel unverändert. */
export function updateUserWithoutNames(request: UpdateUserRequest): UpdateUserRequest {
  if (request.userType.case !== "human" || !request.userType.value.profile) {
    return request;
  }
  const human = request.userType.value;
  const profile = human.profile!;
  const stripped = {
    ...profile,
    givenName: undefined,
    familyName: undefined,
    nickName: undefined,
    displayName: undefined,
    gender: undefined,
  };
  return {
    ...request,
    userType: {
      case: "human",
      value: { ...human, profile: stripped.preferredLanguage !== undefined ? stripped : undefined },
    },
  };
}

/** Das veraltete UpdateHumanUser setzt das Profil nur vollständig; deshalb gar nicht. */
export function updateHumanWithoutProfile(request: UpdateHumanUserRequest): UpdateHumanUserRequest {
  return { ...request, profile: undefined };
}
