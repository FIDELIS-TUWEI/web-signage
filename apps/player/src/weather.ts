import type { WeatherDTO } from "@pulse/shared";
import { useEffect, useState } from "react";
import { createMMKV } from "react-native-mmkv";
import { getWeather } from "./api";

/**
 * Weather for the screen. The CMS does the work (MET Norway, cached per
 * location); the screen just asks every 30 minutes and keeps the last
 * forecast so a short outage doesn't blank it. Past 12 hours a forecast is
 * hidden rather than shown wrong.
 */
export const WEATHER_REFRESH_MS = 30 * 60_000;
export const WEATHER_MAX_AGE_MS = 12 * 3_600_000;

const kv = createMMKV({ id: "pulse-weather" });
const KEY = "weather";

interface Saved {
  weather: WeatherDTO;
  savedAt: number;
}

/** The saved forecast, if it's still recent enough to show. */
export function usableWeather(saved: Saved | null, now: number): WeatherDTO | null {
  if (!saved) return null;
  return now - saved.savedAt <= WEATHER_MAX_AGE_MS ? saved.weather : null;
}

function load(): Saved | null {
  try {
    const raw = kv.getString(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function clearWeather() {
  kv.remove(KEY);
}

export function useWeather(enabled: boolean): WeatherDTO | null {
  const [weather, setWeather] = useState<WeatherDTO | null>(() =>
    enabled ? usableWeather(load(), Date.now()) : null,
  );

  useEffect(() => {
    if (!enabled) {
      // Turned off in the CMS: forget the forecast (the hook already returns null).
      clearWeather();
      return;
    }
    let stopped = false;
    const tick = async () => {
      try {
        const { weather: w } = await getWeather();
        if (stopped) return;
        if (w) kv.set(KEY, JSON.stringify({ weather: w, savedAt: Date.now() } satisfies Saved));
        setWeather(w ?? usableWeather(load(), Date.now()));
      } catch {
        // Offline: keep showing the saved forecast while it's recent enough.
        if (!stopped) setWeather(usableWeather(load(), Date.now()));
      }
    };
    void tick();
    const id = setInterval(() => void tick(), WEATHER_REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [enabled]);

  return enabled ? weather : null;
}
