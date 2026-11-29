/**
 * Per-property screen themes shared by the CMS (previews) and the player.
 * These are tenant brand presets — the product itself is Pulse Digital
 * Signage Solutions and uses the "neutral" theme for its own UI.
 *
 * PLACEHOLDER VALUES: replace colours and font families with each property's
 * official brand kit. Font files are bundled by each app; here we only name
 * the families.
 */
export interface BrandTheme {
  key: "voco" | "argyle" | "neutral";
  displayName: string;
  colors: {
    background: string;
    surface: string;
    primary: string;
    primaryContrast: string;
    accent: string;
    text: string;
    textMuted: string;
    success: string;
    warning: string;
    danger: string;
  };
  fonts: {
    /** Headings on screens — large, readable across a lobby. */
    display: string;
    body: string;
    /** Tabular numerals for forex boards and clocks. */
    numeric: string;
  };
  radius: number;
  /** Relative path to a logo asset bundled in each app, light and dark variants. */
  logo: { onDark: string; onLight: string };
}

export const themes = {
  voco: {
    key: "voco",
    displayName: "voco Nairobi Airport Suites",
    colors: {
      background: "#111111",
      surface: "#1C1C1C",
      primary: "#F2A900",
      primaryContrast: "#111111",
      accent: "#E4572E",
      text: "#FFFFFF",
      textMuted: "#BDBDBD",
      success: "#3DBE7A",
      warning: "#F2A900",
      danger: "#E4572E",
    },
    fonts: { display: "System", body: "System", numeric: "System" },
    radius: 16,
    logo: { onDark: "brands/voco/logo-on-dark.png", onLight: "brands/voco/logo-on-light.png" },
  },
  argyle: {
    key: "argyle",
    displayName: "Argyle Grand Hotel",
    colors: {
      background: "#0E1A2B",
      surface: "#16263D",
      primary: "#C9A45C",
      primaryContrast: "#0E1A2B",
      accent: "#8C2F39",
      text: "#F7F3EA",
      textMuted: "#B8B2A6",
      success: "#4CAF82",
      warning: "#D9A441",
      danger: "#C0392B",
    },
    fonts: { display: "System", body: "System", numeric: "System" },
    radius: 12,
    logo: { onDark: "brands/argyle/logo-on-dark.png", onLight: "brands/argyle/logo-on-light.png" },
  },
  neutral: {
    key: "neutral",
    displayName: "Pulse (default)",
    colors: {
      background: "#0F172A",
      surface: "#1E293B",
      primary: "#6366F1",
      primaryContrast: "#FFFFFF",
      accent: "#22D3EE",
      text: "#F8FAFC",
      textMuted: "#94A3B8",
      success: "#22C55E",
      warning: "#F59E0B",
      danger: "#EF4444",
    },
    fonts: { display: "System", body: "System", numeric: "System" },
    radius: 12,
    logo: { onDark: "brands/neutral/logo.png", onLight: "brands/neutral/logo.png" },
  },
} as const satisfies Record<BrandTheme["key"], BrandTheme>;

export type ThemeKey = keyof typeof themes;

export function getTheme(key: string | null | undefined): BrandTheme {
  return (key && key in themes ? themes[key as ThemeKey] : themes.neutral) as BrandTheme;
}
