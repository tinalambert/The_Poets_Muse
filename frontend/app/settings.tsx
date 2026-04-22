import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  Alert,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { COLORS, FONTS } from "../src/theme";
import {
  loadPrefs,
  scheduleDaily,
  disableDaily,
  isNotificationsSupported,
  type NotifPrefs,
} from "../src/notifications";

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export default function SettingsScreen() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<NotifPrefs>({ enabled: false, hour: 9, minute: 0 });
  const [supported, setSupported] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadPrefs().then(setPrefs);
    isNotificationsSupported().then(setSupported);
  }, []);

  const apply = async (next: NotifPrefs) => {
    setSaving(true);
    try {
      if (next.enabled) {
        await scheduleDaily(next);
      } else {
        await disableDaily();
      }
      setPrefs(next);
    } catch (e: any) {
      Alert.alert("Couldn't schedule", e?.message ?? "Try again.");
      setPrefs({ ...next, enabled: false });
    } finally {
      setSaving(false);
    }
  };

  const formatTime = (h: number, m: number) => {
    const hh = h.toString().padStart(2, "0");
    const mm = m.toString().padStart(2, "0");
    return `${hh}:${mm}`;
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="settings-back-btn"
        >
          <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.topKicker}>— SETTINGS —</Text>
        <View style={{ width: 64 }} />
      </View>

      <View style={styles.body}>
        <Text style={styles.sectionTitle}>Daily Delivery</Text>
        <Text style={styles.sectionBody}>
          A stranger will appear at your doorstep each day at the hour of your choosing.
        </Text>

        <View style={styles.row}>
          <Text style={styles.rowLabel}>Daily prompt notification</Text>
          <Switch
            testID="notif-enabled-switch"
            value={prefs.enabled}
            onValueChange={(v) => apply({ ...prefs, enabled: v })}
            disabled={saving || !supported}
            trackColor={{ false: COLORS.border, true: COLORS.red }}
            thumbColor={COLORS.paperSurface}
          />
        </View>

        {!supported && (
          <Text style={styles.warn}>
            Push notifications require the mobile app (iOS/Android). Open this build in
            Expo Go on your phone to enable.
          </Text>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 28 }]}>Delivery time</Text>
        <Text style={styles.sectionBody}>Currently set for {formatTime(prefs.hour, prefs.minute)} daily.</Text>

        <View style={styles.hourGrid}>
          {HOURS.map((h) => {
            const active = h === prefs.hour;
            return (
              <TouchableOpacity
                key={h}
                style={[styles.hourChip, active && styles.hourChipActive]}
                onPress={() => apply({ ...prefs, hour: h })}
                testID={`hour-${h}`}
              >
                <Text style={[styles.hourText, active && styles.hourTextActive]}>
                  {h.toString().padStart(2, "0")}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.minuteRow}>
          {[0, 15, 30, 45].map((m) => {
            const active = m === prefs.minute;
            return (
              <TouchableOpacity
                key={m}
                style={[styles.minChip, active && styles.minChipActive]}
                onPress={() => apply({ ...prefs, minute: m })}
                testID={`minute-${m}`}
              >
                <Text style={[styles.minText, active && styles.minTextActive]}>
                  :{m.toString().padStart(2, "0")}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.footnote}>
          * notifications run while the app is installed on this device *
          {Platform.OS === "web" ? "\n(preview web view does not support push)" : ""}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: { flexDirection: "row", alignItems: "center", width: 64 },
  backText: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink, marginLeft: 4 },
  topKicker: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
  },
  body: { padding: 20 },
  sectionTitle: {
    fontFamily: FONTS.serif,
    fontSize: 22,
    color: COLORS.ink,
    fontWeight: "700",
    marginBottom: 6,
  },
  sectionBody: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.inkSoft,
    lineHeight: 20,
    marginBottom: 12,
  },
  row: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  rowLabel: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink },
  warn: {
    marginTop: 10,
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkSoft,
    fontStyle: "italic",
    lineHeight: 18,
  },
  hourGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  hourChip: {
    width: 42,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.ink,
    alignItems: "center",
  },
  hourChipActive: { backgroundColor: COLORS.ink },
  hourText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink },
  hourTextActive: { color: COLORS.paperSurface },
  minuteRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  minChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  minChipActive: { backgroundColor: COLORS.ink },
  minText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink },
  minTextActive: { color: COLORS.paperSurface },
  footnote: {
    marginTop: 22,
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkFaint,
    textAlign: "center",
    fontStyle: "italic",
  },
});
