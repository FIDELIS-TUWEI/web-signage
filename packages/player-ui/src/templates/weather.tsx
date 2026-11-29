import { type WeatherDTO, weatherIcon, weatherLabel } from "@pulse/shared";
import { Text, View } from "react-native";
import { usePlayerUI, useScale } from "../context";
import { formatTime } from "../format";

/** Large forecast block for the clock slide. */
export function WeatherPanel({ weather }: { weather: WeatherDTO }) {
  const { theme, timezone } = usePlayerUI();
  const { s, portrait } = useScale();
  const { current, today, hours } = weather;
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: s(theme.radius * 2),
        paddingHorizontal: s(56),
        paddingVertical: s(44),
        minWidth: portrait ? s(860) : s(640),
      }}
    >
      <Text style={{ color: theme.colors.textMuted, fontSize: s(30), fontWeight: "600" }}>
        {weather.location}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: s(8) }}>
        <Text style={{ fontSize: s(120) }}>{weatherIcon(current.symbol)}</Text>
        <Text
          style={{
            color: theme.colors.text,
            fontSize: s(120),
            fontWeight: "300",
            marginLeft: s(28),
            fontVariant: ["tabular-nums"],
          }}
        >
          {current.tempC}°
        </Text>
        <View style={{ marginLeft: s(32), flexShrink: 1 }}>
          <Text style={{ color: theme.colors.text, fontSize: s(40), fontWeight: "600" }}>
            {weatherLabel(current.symbol)}
          </Text>
          {today && (
            <Text style={{ color: theme.colors.textMuted, fontSize: s(30) }}>
              High {today.maxC}° · Low {today.minC}°
            </Text>
          )}
        </View>
      </View>
      {hours.length > 0 && (
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            marginTop: s(28),
            paddingTop: s(24),
            borderTopWidth: s(2),
            borderTopColor: theme.colors.background,
          }}
        >
          {hours.map((h) => (
            <View key={h.at} style={{ alignItems: "center", minWidth: s(120) }}>
              <Text style={{ color: theme.colors.textMuted, fontSize: s(26) }}>
                {formatTime(h.at, timezone)}
              </Text>
              <Text style={{ fontSize: s(48), marginVertical: s(4) }}>{weatherIcon(h.symbol)}</Text>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: s(34),
                  fontWeight: "600",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {h.tempC}°
              </Text>
            </View>
          ))}
        </View>
      )}
      <Text
        style={{
          color: theme.colors.textMuted,
          fontSize: s(18),
          marginTop: s(20),
          textAlign: "right",
        }}
      >
        {weather.attribution}
      </Text>
    </View>
  );
}

/** Compact icon + temperature for the top bar, with the required attribution in small print. */
export function WeatherChip({ weather }: { weather: WeatherDTO }) {
  const { theme } = usePlayerUI();
  const { s } = useScale();
  return (
    <View style={{ alignItems: "flex-end", marginRight: s(44) }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ fontSize: s(52) }}>{weatherIcon(weather.current.symbol)}</Text>
        <Text
          style={{
            color: theme.colors.text,
            fontSize: s(52),
            fontWeight: "600",
            marginLeft: s(12),
            fontVariant: ["tabular-nums"],
          }}
        >
          {weather.current.tempC}°
        </Text>
      </View>
      <Text style={{ color: theme.colors.textMuted, fontSize: s(16) }}>{weather.attribution}</Text>
    </View>
  );
}
