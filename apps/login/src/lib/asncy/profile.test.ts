import { create } from "@zitadel/client";
import {
  AddHumanUserRequestSchema,
  CreateUserRequestSchema,
  UpdateHumanUserRequestSchema,
  UpdateUserRequestSchema,
} from "@zitadel/proto/zitadel/user/v2/user_service_pb";
import { describe, expect, test } from "vitest";
import {
  addHumanUserWithPlaceholder,
  createUserWithPlaceholder,
  NAME_PLACEHOLDER,
  placeholderProfile,
  updateHumanWithoutProfile,
  updateUserWithoutNames,
} from "./profile";

const namesFromIdp = {
  givenName: "Max",
  familyName: "Muster",
  nickName: "maxi",
  displayName: "Max Muster",
  preferredLanguage: "vi",
};

describe("placeholderProfile", () => {
  test("keeps only the placeholder and the preferred language", () => {
    const profile = placeholderProfile(namesFromIdp);
    expect(profile.givenName).toBe(NAME_PLACEHOLDER);
    expect(profile.familyName).toBe(NAME_PLACEHOLDER);
    expect(profile.displayName).toBe(NAME_PLACEHOLDER);
    expect(profile.nickName).toBe("");
    expect(profile.preferredLanguage).toBe("vi");
    expect(JSON.stringify(profile)).not.toMatch(/Max|Muster|maxi/);
  });

  test("never derives a value from the e-mail and works without source", () => {
    const profile = placeholderProfile();
    expect(profile.givenName).toBe("-");
    expect(profile.preferredLanguage).toBeUndefined();
  });
});

describe("create requests", () => {
  test("AddHumanUser drops names passed in the request", () => {
    const request = create(AddHumanUserRequestSchema, {
      username: "max@example.com",
      profile: namesFromIdp,
      email: { email: "max@example.com" },
    });
    const result = addHumanUserWithPlaceholder(request);
    expect(result.profile).toMatchObject({ givenName: "-", familyName: "-", displayName: "-", nickName: "" });
    expect(result.username).toBe("max@example.com");
    expect(result.email?.email).toBe("max@example.com");
  });

  test("CreateUser (IdP auto-creation) drops names and keeps e-mail and IdP links", () => {
    const request = create(CreateUserRequestSchema, {
      organizationId: "org-1",
      userType: {
        case: "human",
        value: {
          profile: namesFromIdp,
          email: { email: "max@example.com" },
          idpLinks: [{ idpId: "idp-1", userId: "ext-1", userName: "max" }],
        },
      },
    });
    const result = createUserWithPlaceholder(request);
    expect(result.userType.case).toBe("human");
    if (result.userType.case !== "human") return;
    expect(result.userType.value.profile).toMatchObject({ givenName: "-", familyName: "-", displayName: "-", nickName: "" });
    expect(result.userType.value.profile?.preferredLanguage).toBe("vi");
    expect(result.userType.value.idpLinks).toHaveLength(1);
    expect(result.organizationId).toBe("org-1");
  });

  test("CreateUser for machines stays untouched", () => {
    const request = create(CreateUserRequestSchema, { userType: { case: "machine", value: { name: "bot" } } });
    expect(createUserWithPlaceholder(request)).toBe(request);
  });
});

describe("update requests", () => {
  test("UpdateUser (IdP auto-update) removes names and keeps the language", () => {
    const request = create(UpdateUserRequestSchema, {
      userId: "u1",
      userType: { case: "human", value: { profile: { ...namesFromIdp, gender: 1 }, email: { email: "max@example.com" } } },
    });
    const result = updateUserWithoutNames(request);
    if (result.userType.case !== "human") throw new Error("expected human");
    const profile = result.userType.value.profile;
    expect(profile?.givenName).toBeUndefined();
    expect(profile?.familyName).toBeUndefined();
    expect(profile?.nickName).toBeUndefined();
    expect(profile?.displayName).toBeUndefined();
    expect(profile?.gender).toBeUndefined();
    expect(profile?.preferredLanguage).toBe("vi");
    expect(result.userType.value.email?.email).toBe("max@example.com");
  });

  test("UpdateUser drops the profile completely when only names were set", () => {
    const request = create(UpdateUserRequestSchema, {
      userId: "u1",
      userType: { case: "human", value: { profile: { givenName: "Max", familyName: "Muster" } } },
    });
    const result = updateUserWithoutNames(request);
    if (result.userType.case !== "human") throw new Error("expected human");
    expect(result.userType.value.profile).toBeUndefined();
  });

  test("UpdateHumanUser never sends a profile", () => {
    const request = create(UpdateHumanUserRequestSchema, {
      userId: "u1",
      profile: { givenName: "Max", familyName: "Muster" },
    });
    expect(updateHumanWithoutProfile(request).profile).toBeUndefined();
    expect(updateHumanWithoutProfile(request).userId).toBe("u1");
  });
});
