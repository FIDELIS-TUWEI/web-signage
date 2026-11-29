import { StyleSheet, Text, View } from "react-native";
import { useNow, usePlayerUI, useScale } from "../context";
import { formatLongDate, formatTime } from "../format";
import { WeatherChip } from "./weather";

/** Property logo (or name) + live clock — top bar of board-style slides. */
export function BrandBar({
  title,
  showClock = true,
}: {
  title?: string | null;
  showClock?: boolean;
}) {
  const { theme, logoUri, propertyName, timezone, media, weather, barWeather } = usePlayerUI();
  const { s } = useScale();
  const now = useNow(1000);
  const { Image } = media;
  return (
    <View
      style={[styles.row, { paddingHorizontal: s(80), paddingTop: s(56), paddingBottom: s(24) }]}
    >
      <View style={styles.left}>
        {logoUri ? (
          <Image uri={logoUri} fit="contain" style={{ width: s(260), height: s(90) }} />
        ) : (
          <Text
            style={{ color: theme.colors.text, fontSize: s(34), fontWeight: "700" }}
            numberOfLines={1}
          >
            {propertyName}
          </Text>
        )}
        {title ? (
          <Text
            style={{
              color: theme.colors.primary,
              fontSize: s(56),
              fontWeight: "800",
              marginLeft: s(48),
            }}
            numberOfLines={1}
          >
            {title}
          </Text>
        ) : null}
      </View>
      {barWeather && weather ? <WeatherChip weather={weather} /> : null}
      {showClock && (
        <View style={styles.right}>
          <Text
            style={{
              color: theme.colors.text,
              fontSize: s(56),
              fontWeight: "700",
              fontVariant: ["tabular-nums"],
            }}
          >
            {formatTime(now, timezone)}
          </Text>
          <Text style={{ color: theme.colors.textMuted, fontSize: s(26) }}>
            {formatLongDate(now, timezone)}
          </Text>
        </View>
      )}
    </View>
  );
}

export function SlideFrame({ children }: { children: React.ReactNode }) {
  const { theme } = usePlayerUI();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  left: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
  right: { alignItems: "flex-end" },
});
