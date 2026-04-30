import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Switch,
  Alert,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { COLORS, FONTS } from "../src/theme";
import { api } from "../src/api";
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

  const [handle, setHandle] = useState("");
  const [url, setUrl] = useState("");
  const [wm, setWm] = useState(false);
  const [profileSavedAt, setProfileSavedAt] = useState<string | null>(null);

  useEffect(() => {
    loadPrefs().then(setPrefs);
    isNotificationsSupported().then(setSupported);
    api
      .profile()
      .then((p) => {
        setHandle(p.handle || "");
        setUrl(p.commission_url || "");
        setWm(!!p.watermark_enabled);
      })
      .catch(() => {});
  }, []);

  const applyNotif = async (next: NotifPrefs) => {
    setSaving(true);
    try {
      if (next.enabled) await scheduleDaily(next);
      else await disableDaily();
      setPrefs(next);
    } catch (e: any) {
      Alert.alert("Couldn't schedule", e?.message ?? "Try again.");
      setPrefs({ ...next, enabled: false });
    } finally {
      setSaving(false);
    }
  };

  const saveProfile = async (overrides?: Partial<{ handle: string; url: string; wm: boolean }>) => {
    try {
      const next = await api.updateProfile({
        handle: overrides?.handle ?? handle,
        commission_url: overrides?.url ?? url,
        watermark_enabled: overrides?.wm ?? wm,
      });
      setHandle(next.handle);
      setUrl(next.commission_url);
      setWm(next.watermark_enabled);
      setProfileSavedAt(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      );
    } catch {
      Alert.alert("Couldn't save", "Please try again.");
    }
  };

  const fmt = (h: number, m: number) =>
    `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;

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

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* Poet Profile */}
          <Text style={styles.sectionTitle}>Poet Signature</Text>
          <Text style={styles.sectionBody}>
            Sign your exported cards and chapbooks. Optional watermark turns every share into a tiny business card.
          </Text>

          <Text style={styles.inputLabel}>Handle</Text>
          <View style={styles.handleRow}>
            <Text style={styles.at}>@</Text>
            <TextInput
              testID="profile-handle-input"
              value={handle}
              onChangeText={setHandle}
              onBlur={() => saveProfile()}
              placeholder="janepoet"
              placeholderTextColor={COLORS.inkFaint}
              autoCapitalize="none"
              style={styles.input}
              maxLength={40}
            />
          </View>

          <Text style={[styles.inputLabel, { marginTop: 14 }]}>Commission URL</Text>
          <TextInput
            testID="profile-url-input"
            value={url}
            onChangeText={setUrl}
            onBlur={() => saveProfile()}
            placeholder="janepoet.co"
            placeholderTextColor={COLORS.inkFaint}
            autoCapitalize="none"
            keyboardType="url"
            style={styles.input}
            maxLength={120}
          />

          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.rowLabel}>Show watermark on exports</Text>
              <Text style={styles.rowHelp}>
                Small red footer: “commissioned by @handle · url”
              </Text>
            </View>
            <Switch
              testID="profile-watermark-switch"
              value={wm}
              onValueChange={(v) => {
                setWm(v);
                saveProfile({ wm: v });
              }}
              trackColor={{ false: COLORS.border, true: COLORS.red }}
              thumbColor={COLORS.paperSurface}
            />
          </View>

          <TouchableOpacity
            testID="profile-save-btn"
            style={styles.saveBtn}
            onPress={() => saveProfile()}
          >
            <Text style={styles.saveBtnText}>
              SAVE SIGNATURE{profileSavedAt ? ` · saved ${profileSavedAt}` : ""}
            </Text>
          </TouchableOpacity>

          {/* Notifications */}
          <Text style={[styles.sectionTitle, { marginTop: 36 }]}>Daily Delivery</Text>
          <Text style={styles.sectionBody}>
            A stranger will appear at your doorstep each day at the hour of your choosing.
          </Text>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Daily prompt notification</Text>
            <Switch
              testID="notif-enabled-switch"
              value={prefs.enabled}
              onValueChange={(v) => applyNotif({ ...prefs, enabled: v })}
              disabled={saving || !supported}
              trackColor={{ false: COLORS.border, true: COLORS.red }}
              thumbColor={COLORS.paperSurface}
            />
          </View>

          {!supported && (
            <Text style={styles.warn}>
              Push notifications require the mobile app (iOS/Android). Open this build in Expo Go on your phone to enable.
            </Text>
          )}

          <Text style={[styles.sectionTitle, { marginTop: 22 }]}>Delivery time</Text>
          <Text style={styles.sectionBody}>Currently set for {fmt(prefs.hour, prefs.minute)} daily.</Text>

          <View style={styles.hourGrid}>
            {HOURS.map((h) => {
              const active = h === prefs.hour;
              return (
                <TouchableOpacity
                  key={h}
                  style={[styles.hourChip, active && styles.hourChipActive]}
                  onPress={() => applyNotif({ ...prefs, hour: h })}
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
                  onPress={() => applyNotif({ ...prefs, minute: m })}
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

          <TouchableOpacity
            onPress={() => router.push("/support")}
            style={styles.privacyLink}
            testID="open-support-link"
          >
            <Ionicons name="help-circle-outline" size={14} color={COLORS.inkSoft} />
            <Text style={styles.privacyLinkText}>Support & Help</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push("/privacy")}
            style={styles.privacyLink}
            testID="open-privacy-link"
          >
            <Ionicons name="shield-outline" size={14} color={COLORS.inkSoft} />
            <Text style={styles.privacyLinkText}>Privacy Policy</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  topBar: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  backBtn: { flexDirection: "row", alignItems: "center", width: 64 },
  backText: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink, marginLeft: 4 },
  topKicker: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 60 },
  sectionTitle: { fontFamily: FONTS.serif, fontSize: 22, color: COLORS.ink, fontWeight: "700", marginBottom: 6 },
  sectionBody: { fontFamily: FONTS.mono, fontSize: 13, color: COLORS.inkSoft, lineHeight: 20, marginBottom: 12 },
  inputLabel: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft, letterSpacing: 2, textTransform: "uppercase", marginBottom: 6 },
  handleRow: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.paperSurface, paddingHorizontal: 10 },
  at: { fontFamily: FONTS.mono, fontSize: 16, color: COLORS.inkSoft, marginRight: 4 },
  input: {
    flex: 1, paddingVertical: 12, fontFamily: FONTS.mono, fontSize: 15, color: COLORS.ink,
    borderWidth: 0,
    ...Platform.select({ web: { outlineStyle: "none" } as any, default: {} }),
  },
  row: {
    marginTop: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border,
  },
  rowLabel: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink },
  rowHelp: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, marginTop: 4 },
  saveBtn: { marginTop: 14, backgroundColor: COLORS.ink, paddingVertical: 12, alignItems: "center" },
  saveBtnText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.paperSurface, letterSpacing: 2, fontWeight: "700" },
  warn: { marginTop: 10, fontFamily: FONTS.mono, fontSize: 12, color: COLORS.inkSoft, fontStyle: "italic", lineHeight: 18 },
  hourGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  hourChip: { width: 42, paddingVertical: 8, borderWidth: 1, borderColor: COLORS.ink, alignItems: "center" },
  hourChipActive: { backgroundColor: COLORS.ink },
  hourText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink },
  hourTextActive: { color: COLORS.paperSurface },
  minuteRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  minChip: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: COLORS.ink },
  minChipActive: { backgroundColor: COLORS.ink },
  minText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink },
  minTextActive: { color: COLORS.paperSurface },
  footnote: { marginTop: 22, fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkFaint, textAlign: "center", fontStyle: "italic" },
  privacyLink: {
    marginTop: 22, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 10,
  },
  privacyLinkText: {
    fontFamily: FONTS.mono, fontSize: 12, color: COLORS.inkSoft,
    letterSpacing: 1.5, textDecorationLine: "underline",
  },
});
