import { useEffect } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

/**
 * "Identify" command: a pulsing border and the screen's name in large type,
 * so a technician can tell which physical panel is which.
 */
export function IdentifyOverlay({
  until,
  onDone,
  screenName,
  zoneName,
  propertyName,
}: {
  until: number;
  onDone: () => void;
  screenName: string;
  zoneName: string | null;
  propertyName: string;
}) {
  const { width, height } = useWindowDimensions();
  const k = Math.min(width / 1920, height / 1080) || 1;
  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = withRepeat(withTiming(0.25, { duration: 600 }), -1, true);
    const id = setTimeout(onDone, Math.max(0, until - Date.now()));
    return () => clearTimeout(id);
  }, [until, onDone, pulse]);

  const border = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { borderWidth: 24 * k, borderColor: "#F59E0B" }, border]}
      />
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        <View
          style={{
            backgroundColor: "rgba(0,0,0,0.85)",
            paddingHorizontal: 72 * k,
            paddingVertical: 48 * k,
            borderRadius: 32 * k,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#F59E0B", fontSize: 36 * k, fontWeight: "700", letterSpacing: 4 }}>
            IDENTIFY
          </Text>
          <Text
            style={{ color: "#FFFFFF", fontSize: 110 * k, fontWeight: "800", textAlign: "center" }}
            numberOfLines={2}
          >
            {screenName}
          </Text>
          <Text style={{ color: "#CBD5E1", fontSize: 40 * k, marginTop: 12 * k }}>
            {[zoneName, propertyName].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </View>
    </View>
  );
}
