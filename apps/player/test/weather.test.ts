import type { WeatherDTO } from "@pulse/shared";
import { usableWeather, WEATHER_MAX_AGE_MS } from "../src/weather";

jest.mock("react-native-mmkv", () => ({
  createMMKV: () => ({ getString: () => undefined, set: () => undefined, remove: () => undefined }),
}));
jest.mock("../src/api", () => ({ getWeather: jest.fn() }));

const w = { location: "Nairobi", current: { tempC: 24 } } as unknown as WeatherDTO;

describe("screen weather", () => {
  it("shows a saved forecast for up to 12 hours, then hides it", () => {
    const savedAt = 1_000_000;
    expect(usableWeather(null, savedAt)).toBeNull();
    expect(usableWeather({ weather: w, savedAt }, savedAt + 60_000)).toBe(w);
    expect(usableWeather({ weather: w, savedAt }, savedAt + WEATHER_MAX_AGE_MS)).toBe(w);
    expect(usableWeather({ weather: w, savedAt }, savedAt + WEATHER_MAX_AGE_MS + 1)).toBeNull();
  });
});
