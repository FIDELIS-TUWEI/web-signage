import type { WeatherDTO } from "@pulse/shared";
import type { BrandTheme } from "@pulse/ui-tokens";
import {
  type ComponentType,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ImageStyle, StyleProp, ViewStyle } from "react-native";

export type Fit = "cover" | "contain";

/** Host-provided media renderers: expo-image/expo-video on Android, <img>/<video> in the CMS preview. */
export interface MediaComponents {
  Image: ComponentType<{ uri: string; style?: StyleProp<ImageStyle>; fit: Fit }>;
  Video: ComponentType<{
    uri: string;
    posterUri?: string | null;
    style?: StyleProp<ViewStyle>;
    fit: Fit;
    /** Only the visible slide plays; preloaded slides stay paused. */
    playing: boolean;
    muted: boolean;
    onEnd?: () => void;
  }>;
}

export interface Stage {
  width: number;
  height: number;
}

export interface PlayerUIValue {
  theme: BrandTheme;
  timezone: string;
  propertyName: string;
  logoUri: string | null;
  /** Server-offset-corrected clock. */
  now: () => Date;
  stage: Stage;
  media: MediaComponents;
  volume: number;
  /** Latest forecast for the property, or null (none configured / unavailable). */
  weather?: WeatherDTO | null;
  /** Show the compact weather next to the clock in board top bars (screen setting). */
  barWeather?: boolean;
}

const Ctx = createContext<PlayerUIValue | null>(null);

export function PlayerUIProvider({
  value,
  children,
}: {
  value: PlayerUIValue;
  children: ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayerUI(): PlayerUIValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePlayerUI must be used inside <PlayerUIProvider>");
  return v;
}

/**
 * Templates are laid out on a 1920×1080 (or 1080×1920) design canvas and
 * scaled to the real screen, so 1080p and 4K panels look identical.
 */
export function useScale() {
  const { stage } = usePlayerUI();
  return useMemo(() => {
    const portrait = stage.height > stage.width;
    const base = portrait ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 };
    const k = Math.min(stage.width / base.w, stage.height / base.h);
    return { portrait, s: (n: number) => Math.round(n * k * 100) / 100 };
  }, [stage.width, stage.height]);
}

/** Re-renders every `intervalMs` with the corrected current time. */
export function useNow(intervalMs = 1000): Date {
  const { now } = usePlayerUI();
  const [t, setT] = useState(() => now());
  useEffect(() => {
    const id = setInterval(() => setT(now()), intervalMs);
    return () => clearInterval(id);
  }, [now, intervalMs]);
  return t;
}
