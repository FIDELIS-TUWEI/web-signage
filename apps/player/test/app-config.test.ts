import { buildConfig } from "../app.config";

const perms = (variant: string) => {
  const c = buildConfig({}, {
    APP_VARIANT: variant,
    EAS_PROJECT_ID: "11111111-2222-3333-4444-555555555555",
  } as unknown as NodeJS.ProcessEnv);
  return { c, allowed: c.android?.permissions ?? [], blocked: c.android?.blockedPermissions ?? [] };
};

describe("build variants", () => {
  it("sideload APK can install its own updates", () => {
    const { c, allowed, blocked } = perms("sideload");
    expect(allowed).toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(blocked).not.toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(c.extra).toMatchObject({ selfUpdate: true, variant: "sideload" });
    expect(c.android?.package).toBe("com.pulsedigitalsignage.player");
  });

  it("Play Store build never requests install permission (Play policy)", () => {
    const { c, allowed, blocked } = perms("production");
    expect(allowed).not.toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(blocked).toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(c.extra).toMatchObject({ selfUpdate: false });
    expect(c.android?.package).toBe("com.pulsedigitalsignage.player");
  });

  it("dev client installs side by side and has OTA off", () => {
    const { c } = perms("development");
    expect(c.android?.package).toBe("com.pulsedigitalsignage.player.dev");
    expect(c.updates?.enabled).toBe(false);
  });

  it("OTA never blocks startup and is fingerprint-gated", () => {
    const { c } = perms("sideload");
    expect(c.updates).toMatchObject({
      checkAutomatically: "NEVER",
      fallbackToCacheTimeout: 0,
      url: "https://u.expo.dev/11111111-2222-3333-4444-555555555555",
    });
    expect(c.runtimeVersion).toEqual({ policy: "fingerprint" });
  });

  it("OTA is disabled without an EAS project, and unknown variants fail fast", () => {
    expect(
      buildConfig({}, {
        APP_VARIANT: "sideload",
        EAS_PROJECT_ID: "",
      } as unknown as NodeJS.ProcessEnv).updates,
    ).toEqual({ enabled: false });
    expect(() => buildConfig({}, { APP_VARIANT: "beta" } as unknown as NodeJS.ProcessEnv)).toThrow(
      /Unknown APP_VARIANT/,
    );
  });

  it("refuses an EAS cloud build that would ship without the OTA update URL", () => {
    const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
    expect(() =>
      buildConfig({}, env({ APP_VARIANT: "sideload", EAS_BUILD: "true", EAS_PROJECT_ID: "" })),
    ).toThrow(/EAS_PROJECT_ID is not set/);
    expect(
      buildConfig({}, env({ APP_VARIANT: "sideload", EAS_BUILD: "true", EAS_PROJECT_ID: "p1" }))
        .updates,
    ).toMatchObject({ url: "https://u.expo.dev/p1" });
    // Local runs (tests, prebuild checks) and dev clients don't need it.
    expect(() =>
      buildConfig({}, env({ APP_VARIANT: "development", EAS_BUILD: "true" })),
    ).not.toThrow();
  });

  it("is linked to the pulse-signage-player EAS project by default", () => {
    const c = buildConfig({}, { APP_VARIANT: "sideload" } as unknown as NodeJS.ProcessEnv);
    expect(c.extra?.eas).toEqual({ projectId: "06f9139b-42a7-458f-be8a-bf2779c0eb6f" });
    expect(c.owner).toBe("ftuwei");
    expect(c.updates).toMatchObject({
      url: "https://u.expo.dev/06f9139b-42a7-458f-be8a-bf2779c0eb6f",
    });
  });

  it("adds the Sentry upload plugin only when a Sentry project is configured", () => {
    const names = (env: Record<string, string>) =>
      (
        buildConfig({}, { APP_VARIANT: "sideload", ...env } as unknown as NodeJS.ProcessEnv)
          .plugins ?? []
      ).map((p) => (Array.isArray(p) ? p[0] : p));
    expect(names({})).not.toContain("@sentry/react-native/expo");
    expect(names({ SENTRY_ORG: "pulse", SENTRY_PROJECT: "pulse-player" })).toContain(
      "@sentry/react-native/expo",
    );
  });
});
