import { PRODUCT, type PairStartDTO } from "@pulse/shared";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { pairingStatus, startPairing } from "@/api";
import { API_URL, PAIR_POLL_MS } from "@/config";
import { saveDevice } from "@/storage";
import { backoffMs } from "@/sync";

const C = {
  bg: "#0F172A",
  surface: "#1E293B",
  text: "#F8FAFC",
  muted: "#94A3B8",
  accent: "#818CF8",
  danger: "#F87171",
};

/**
 * First launch: show a 6-digit code + QR. An admin enters it in the CMS
 * (Screens → Pair screen) or scans the QR; the screen then receives its
 * device token and starts playing.
 */
export default function PairScreen() {
  const { width, height } = useWindowDimensions();
  const k = Math.min(width / 1920, height / 1080, 2) || 1;
  const [pairing, setPairing] = useState<PairStartDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Bumping this requests a fresh code (button, or when the current one expires). */
  const [codeRequest, setCodeRequest] = useState(0);
  const requestCode = useCallback(() => setCodeRequest((n) => n + 1), []);

  // Get a code; retry with backoff while the server is unreachable.
  useEffect(() => {
    let cancelled = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const go = async () => {
      try {
        const p = await startPairing();
        if (cancelled) return;
        setPairing(p);
        setError(null);
      } catch {
        if (cancelled) return;
        setError(`Can't reach ${API_URL || "the server"}. Check the network — retrying…`);
        retry = setTimeout(() => void go(), backoffMs(attempt++));
      }
    };
    void go();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [codeRequest]);

  // Poll until claimed; get a fresh code when this one expires.
  useEffect(() => {
    if (!pairing) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (stopped) return;
      try {
        const s = await pairingStatus(pairing.code, pairing.pollSecret);
        if (s.status === "paired") {
          await saveDevice(s.deviceToken, s.screenId);
          router.replace("/play");
          return;
        }
        if (s.status === "expired") {
          requestCode();
          return;
        }
        setError(null);
      } catch {
        setError("Connection lost — retrying…");
      }
      if (!stopped) timer = setTimeout(() => void poll(), PAIR_POLL_MS);
    };
    timer = setTimeout(() => void poll(), PAIR_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pairing, requestCode]);

  const code = pairing?.code ?? "······";
  return (
    <View style={[styles.root, { padding: 64 * k }]}>
      <View style={[styles.row, { gap: 96 * k }]}>
        <View style={{ maxWidth: 900 * k }}>
          <Text style={{ color: C.accent, fontSize: 30 * k, fontWeight: "700", letterSpacing: 2 }}>
            {PRODUCT.shortName.toUpperCase()}
          </Text>
          <Text style={{ color: C.text, fontSize: 64 * k, fontWeight: "800", marginTop: 16 * k }}>
            Pair this screen
          </Text>
          <Text style={{ color: C.muted, fontSize: 30 * k, marginTop: 24 * k, lineHeight: 44 * k }}>
            1. In the CMS, open Screens → Pair screen{"\n"}2. Enter this code (or scan the QR code)
            {"\n"}3. Choose the zone — content appears in seconds
          </Text>
          <View
            style={[
              styles.code,
              {
                marginTop: 48 * k,
                paddingVertical: 24 * k,
                paddingHorizontal: 48 * k,
                borderRadius: 24 * k,
              },
            ]}
          >
            <Text
              accessibilityLabel={`Pairing code ${code.split("").join(" ")}`}
              style={{
                color: C.text,
                fontSize: 120 * k,
                fontWeight: "800",
                letterSpacing: 24 * k,
                fontVariant: ["tabular-nums"],
              }}
            >
              {code}
            </Text>
          </View>
          {error ? (
            <Text style={{ color: C.danger, fontSize: 26 * k, marginTop: 24 * k }}>{error}</Text>
          ) : null}
          {pairing ? (
            <Text style={{ color: C.muted, fontSize: 22 * k, marginTop: 24 * k }}>
              The code refreshes automatically every 15 minutes.
            </Text>
          ) : null}
        </View>
        {pairing ? (
          <View style={{ backgroundColor: "#fff", padding: 24 * k, borderRadius: 24 * k }}>
            <QRCode value={pairing.pairUrl} size={360 * k} />
          </View>
        ) : null}
      </View>
      <Pressable
        focusable
        hasTVPreferredFocus
        onPress={requestCode}
        style={({ focused, pressed }) => [
          styles.button,
          {
            marginTop: 56 * k,
            paddingHorizontal: 32 * k,
            paddingVertical: 14 * k,
            borderRadius: 999,
          },
          (focused || pressed) && styles.buttonFocused,
        ]}
      >
        <Text style={{ color: C.text, fontSize: 24 * k }}>New code</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "center" },
  code: { backgroundColor: C.surface, alignSelf: "flex-start" },
  button: { borderWidth: 2, borderColor: C.surface },
  buttonFocused: { borderColor: C.accent, backgroundColor: C.surface },
});
