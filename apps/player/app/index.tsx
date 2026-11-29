import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { getDeviceToken } from "@/storage";

/** Paired screens go straight to playback; new ones show a pairing code. */
export default function Index() {
  const [target, setTarget] = useState<"/play" | "/pair" | null>(null);
  useEffect(() => {
    void getDeviceToken().then((t) => setTarget(t ? "/play" : "/pair"));
  }, []);
  if (!target) {
    return (
      <View
        style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}
      >
        <ActivityIndicator color="#818CF8" size="large" />
      </View>
    );
  }
  return <Redirect href={target} />;
}
