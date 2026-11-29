import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { createMMKV } from "react-native-mmkv";
import { deviceActions, useDiagnostics } from "@/device/controller";
import { MAX_PIN_ATTEMPTS, PIN_LOCKOUT_MS, verifyPin } from "@/device/pin";

const C = {
  bg: "#0B1120",
  surface: "#1E293B",
  text: "#F8FAFC",
  muted: "#94A3B8",
  accent: "#818CF8",
  danger: "#F87171",
  ok: "#4ADE80",
};
const kv = createMMKV({ id: "pulse-device" });
const sha256 = (s: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s);

/** Focusable, remote-friendly button. */
function Btn({
  label,
  onPress,
  danger,
  preferred,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  preferred?: boolean;
}) {
  return (
    <Pressable
      focusable
      hasTVPreferredFocus={preferred}
      onPress={onPress}
      style={({ focused, pressed }) => [
        styles.btn,
        (focused || pressed) && {
          borderColor: danger ? C.danger : C.accent,
          backgroundColor: "#273449",
        },
      ]}
    >
      <Text style={[styles.btnText, danger && { color: C.danger }]}>{label}</Text>
    </Pressable>
  );
}

function PinPad({ onUnlock }: { onUnlock: () => void }) {
  const d = useDiagnostics();
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  const submit = async () => {
    if ((kv.getNumber("maintenance.lockedUntil") ?? 0) > Date.now()) {
      setLocked(true);
      setPin("");
      return;
    }
    setLocked(false);
    if (await verifyPin(pin, d.maintenancePinHash, sha256)) {
      kv.set("maintenance.failures", 0);
      onUnlock();
      return;
    }
    const failures = (kv.getNumber("maintenance.failures") ?? 0) + 1;
    kv.set("maintenance.failures", failures);
    if (failures >= MAX_PIN_ATTEMPTS) {
      kv.set("maintenance.lockedUntil", Date.now() + PIN_LOCKOUT_MS);
      kv.set("maintenance.failures", 0);
      setLocked(true);
      setMsg("Too many attempts. Locked for 5 minutes.");
    } else setMsg(`Wrong PIN (${MAX_PIN_ATTEMPTS - failures} left)`);
    setPin("");
  };

  if (!d.maintenancePinHash) {
    return (
      <View style={styles.center}>
        <Text style={styles.h1}>Maintenance locked</Text>
        <Text style={styles.p}>
          No maintenance PIN is set for this property. An IT Manager can set one in the CMS under
          Settings.
        </Text>
        <Btn label="Close" preferred onPress={() => router.back()} />
      </View>
    );
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"];
  return (
    <View style={styles.center}>
      <Text style={styles.h1}>Enter maintenance PIN</Text>
      <Text style={[styles.h1, { letterSpacing: 16, minHeight: 56 }]}>
        {"•".repeat(pin.length)}
      </Text>
      {msg || locked ? (
        <Text style={{ color: C.danger, fontSize: 20, marginBottom: 12 }}>
          {locked ? "Locked — try again later." : msg}
        </Text>
      ) : null}
      <View style={styles.pad}>
        {keys.map((k, i) => (
          <Btn
            key={k}
            label={k}
            preferred={i === 0}
            onPress={() => {
              if (k === "⌫") setPin((p) => p.slice(0, -1));
              else if (k === "OK") void submit();
              else if (pin.length < 8) setPin((p) => p + k);
            }}
          />
        ))}
      </View>
      <Btn label="Cancel" onPress={() => router.back()} />
    </View>
  );
}

function Row({ k, v, ok }: { k: string; v: string; ok?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.k}>{k}</Text>
      <Text style={[styles.v, ok === true && { color: C.ok }, ok === false && { color: C.danger }]}>
        {v}
      </Text>
    </View>
  );
}

function Menu() {
  const d = useDiagnostics();
  const a = deviceActions();
  const t = d.telemetry as Record<string, number | string | null | undefined>;
  const [note, setNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "unpair" | "owner">(null);
  // Clock for "x seconds ago", ticked outside render.
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const run = (label: string, fn?: () => unknown) => {
    void Promise.resolve(fn?.()).then(() => setNote(`${label} — done`));
  };
  const ago = (ts: number | null) =>
    ts && now ? `${Math.max(0, Math.round((now - ts) / 1000))}s ago` : "never";
  const n = (v: unknown, unit: string) =>
    typeof v === "number" ? `${Math.round(v)} ${unit}` : "—";

  return (
    <ScrollView contentContainerStyle={{ padding: 48 }}>
      <Text style={styles.h1}>Maintenance</Text>
      <Text style={styles.p}>
        {d.screenName ?? "Unpaired"} · {d.zoneName ?? "—"} · {d.propertyName ?? "—"}
      </Text>
      <View style={{ flexDirection: "row", gap: 48, flexWrap: "wrap" }}>
        <View style={{ minWidth: 420 }}>
          <Row k="Network" v={d.online ? "Online" : "Offline"} ok={d.online} />
          <Row k="Realtime" v={d.realtime} ok={d.realtime === "connected"} />
          <Row k="Last content sync" v={ago(d.lastSyncAt)} />
          <Row k="Last heartbeat" v={ago(d.lastHeartbeatAt)} />
          <Row k="Content version" v={String(d.contentVersion ?? "—")} />
          <Row k="Kiosk" v={d.kioskActive ? "On" : "Off"} />
          <Row k="Device owner" v={d.deviceOwner ? "Yes" : "No"} />
        </View>
        <View style={{ minWidth: 420 }}>
          <Row k="App version" v={d.appVersion ?? "—"} />
          <Row k="Uptime (app)" v={n(t.uptimeSec, "s")} />
          <Row k="Free storage" v={n(t.freeStorageMb, "MB")} />
          <Row k="Media cache" v={n(t.cacheMb, "MB")} />
          <Row k="App memory" v={n(t.appMemoryMb, "MB")} />
          <Row k="Free memory" v={n(t.availMemoryMb, "MB")} />
          <Row k="IP / network" v={`${t.ip ?? "—"} · ${t.networkType ?? "—"}`} />
        </View>
      </View>
      {t.lastError ? (
        <Text style={[styles.p, { color: C.danger }]}>Last error: {String(t.lastError)}</Text>
      ) : null}
      {note ? <Text style={[styles.p, { color: C.ok }]}>{note}</Text> : null}

      {confirm ? (
        <View style={{ marginTop: 24 }}>
          <Text style={styles.p}>
            {confirm === "unpair"
              ? "Unpair this screen? It will stop showing content and display a new pairing code."
              : "Release device owner? Kiosk mode will be removed and must be re-provisioned with adb."}
          </Text>
          <View style={styles.actions}>
            <Btn label="Cancel" preferred onPress={() => setConfirm(null)} />
            <Btn
              label="Yes, continue"
              danger
              onPress={() =>
                void Promise.resolve(
                  confirm === "unpair" ? a?.unpair() : a?.releaseDeviceOwner(),
                ).then(() => setConfirm(null))
              }
            />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <Btn label="Back to playback" preferred onPress={() => router.back()} />
          <Btn label="Force sync" onPress={() => run("Sync requested", a?.forceSync)} />
          <Btn label="Identify" onPress={() => run("Identify shown", () => a?.identify(20))} />
          <Btn label="Clear cache" onPress={() => run("Cache cleared", a?.clearCache)} />
          {d.deviceOwner ? (
            <Btn
              label={d.kioskActive ? "Exit kiosk" : "Enter kiosk"}
              onPress={() =>
                run(d.kioskActive ? "Kiosk off" : "Kiosk on", () => a?.setKiosk(!d.kioskActive))
              }
            />
          ) : null}
          <Btn label="Restart app" onPress={() => void a?.restart()} />
          <Btn label="Unpair" danger onPress={() => setConfirm("unpair")} />
          {d.deviceOwner ? (
            <Btn label="Release device owner" danger onPress={() => setConfirm("owner")} />
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

/** Hidden, PIN-protected maintenance menu (works offline). */
export default function Maintenance() {
  const [unlocked, setUnlocked] = useState(false);
  return (
    <View style={styles.root}>
      {unlocked ? <Menu /> : <PinPad onUnlock={() => setUnlocked(true)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  h1: { color: C.text, fontSize: 40, fontWeight: "800", marginBottom: 16 },
  p: { color: C.muted, fontSize: 22, marginBottom: 16, maxWidth: 900 },
  pad: { flexDirection: "row", flexWrap: "wrap", width: 3 * 132, gap: 12, marginBottom: 16 },
  btn: {
    minWidth: 120,
    paddingVertical: 18,
    paddingHorizontal: 24,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: C.surface,
    backgroundColor: C.surface,
    alignItems: "center",
  },
  btnText: { color: C.text, fontSize: 24, fontWeight: "600" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.surface,
  },
  k: { color: C.muted, fontSize: 20 },
  v: { color: C.text, fontSize: 20, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 16, marginTop: 24 },
});
