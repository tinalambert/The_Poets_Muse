import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { api } from "../../src/api";
import { COLORS, FONTS } from "../../src/theme";

export default function DraftScreen() {
  const { id, persona, scenario, category } = useLocalSearchParams<{
    id: string;
    persona?: string;
    scenario?: string;
    category?: string;
  }>();
  const router = useRouter();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [busyFinish, setBusyFinish] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stampOpacity = useRef(new Animated.Value(0)).current;
  const stampScale = useRef(new Animated.Value(0.6)).current;
  const stampRotate = useRef(new Animated.Value(0)).current;

  const playFinishedStamp = () => {
    stampOpacity.setValue(0);
    stampScale.setValue(1.4);
    stampRotate.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(stampOpacity, { toValue: 1, duration: 120, useNativeDriver: true }),
        Animated.delay(600),
        Animated.timing(stampOpacity, { toValue: 0, duration: 250, useNativeDriver: true }),
      ]),
      Animated.spring(stampScale, {
        toValue: 1, friction: 5, tension: 80, useNativeDriver: true,
      }),
      Animated.timing(stampRotate, {
        toValue: 1, duration: 260, useNativeDriver: true,
      }),
    ]).start();
  };

  useEffect(() => {
    if (!id) return;
    api
      .getDraft(id as string)
      .then((d) => {
        setText(d.text || "");
        setFinished(!!d.finished);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  const persistNow = useCallback(
    async (value: string) => {
      if (!id) return;
      try {
        await api.saveDraft(id, value);
        setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      } catch {}
    },
    [id]
  );

  const handleChange = (v: string) => {
    setText(v);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => persistNow(v), 800);
  };

  const handleSaveNow = async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await persistNow(text);
  };

  const handleToggleFinish = async () => {
    if (!id || busyFinish) return;
    if (!finished && !text.trim()) {
      Alert.alert("Nothing to finish", "Write something first.");
      return;
    }
    setBusyFinish(true);
    try {
      await handleSaveNow();
      if (finished) {
        await api.unfinishDraft(id as string);
        setFinished(false);
      } else {
        await api.finishDraft(id as string);
        setFinished(true);
        playFinishedStamp();
      }
    } catch {
      Alert.alert("Couldn't update", "Try again.");
    } finally {
      setBusyFinish(false);
    }
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(text);
    if (Platform.OS === "web") Alert.alert("Copied", "Your poem is on the clipboard.");
  };

  const wc = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={async () => {
              await handleSaveNow();
              router.back();
            }}
            testID="draft-back-btn"
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.topKicker}>— THE DESK —</Text>
          <View style={styles.topRight}>
            <TouchableOpacity
              onPress={async () => {
                await handleSaveNow();
                router.push({
                  pathname: "/export/[id]",
                  params: {
                    id: id as string,
                    persona: persona || "",
                    scenario: scenario || "",
                    category: category || "",
                  },
                });
              }}
              testID="draft-export-btn"
              style={styles.topIconBtn}
            >
              <Ionicons name="image-outline" size={22} color={COLORS.ink} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleCopy} testID="draft-copy-btn" style={styles.topIconBtn}>
              <Ionicons name="copy-outline" size={22} color={COLORS.ink} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* Context header */}
          {(persona || scenario) && (
            <View style={styles.contextBox} testID="draft-context">
              <Text style={styles.contextLabel}>The request</Text>
              {persona && <Text style={styles.contextPersona}>From: {persona}</Text>}
              {scenario && <Text style={styles.contextScenario}>{scenario}</Text>}
            </View>
          )}

          <Text style={styles.label}>Your poem</Text>

          {loading ? (
            <ActivityIndicator color={COLORS.red} style={{ marginTop: 24 }} />
          ) : (
            <TextInput
              testID="draft-textarea"
              value={text}
              onChangeText={handleChange}
              multiline
              autoFocus
              placeholder={
                "Begin typing.\nLeft-aligned, ragged right.\nLet the first line arrive before you second-guess it."
              }
              placeholderTextColor={COLORS.inkFaint}
              style={styles.textarea}
              textAlignVertical="top"
            />
          )}

          <View style={styles.footerRow}>
            <Text style={styles.meta}>
              {wc} {wc === 1 ? "word" : "words"}
              {savedAt ? ` · saved ${savedAt}` : " · typing…"}
            </Text>
            <TouchableOpacity
              onPress={handleSaveNow}
              style={styles.saveBtn}
              testID="draft-save-btn"
            >
              <Ionicons name="save-outline" size={16} color={COLORS.paperSurface} />
              <Text style={styles.saveBtnText}>SAVE</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={handleToggleFinish}
            disabled={busyFinish || loading}
            testID="draft-finish-btn"
            style={[
              styles.finishBtn,
              finished ? styles.finishBtnActive : styles.finishBtnIdle,
            ]}
          >
            {busyFinish ? (
              <ActivityIndicator color={finished ? COLORS.ink : COLORS.paperSurface} />
            ) : (
              <>
                <Ionicons
                  name={finished ? "checkmark-circle" : "checkmark-circle-outline"}
                  size={20}
                  color={finished ? COLORS.ink : COLORS.paperSurface}
                />
                <Text
                  style={[
                    styles.finishBtnText,
                    finished && { color: COLORS.ink },
                  ]}
                >
                  {finished ? "FINISHED · TAP TO UNFINISH" : "MARK AS FINISHED"}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>

        {/* Quiet finished stamp overlay */}
        <Animated.View
          pointerEvents="none"
          testID="finished-stamp"
          style={[
            styles.stampOverlay,
            {
              opacity: stampOpacity,
              transform: [
                { scale: stampScale },
                {
                  rotate: stampRotate.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["-18deg", "-8deg"],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={styles.stampOverlayText}>FINISHED</Text>
          <View style={styles.stampOverlayRule} />
          <Text style={styles.stampOverlaySub}>— typed with care —</Text>
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  flex: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: { flexDirection: "row", alignItems: "center" },
  topRight: { flexDirection: "row", alignItems: "center", gap: 4 },
  topIconBtn: { padding: 6 },
  backText: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink, marginLeft: 4 },
  topKicker: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
  },
  scroll: { padding: 20, paddingBottom: 40 },
  contextBox: {
    backgroundColor: COLORS.paperSurface,
    padding: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.red,
    marginBottom: 20,
  },
  contextLabel: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkSoft,
    letterSpacing: 2,
    marginBottom: 6,
  },
  contextPersona: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.ink,
    fontWeight: "600",
    marginBottom: 6,
  },
  contextScenario: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.ink,
    lineHeight: 20,
  },
  label: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 2.5,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  textarea: {
    minHeight: 320,
    backgroundColor: COLORS.paperSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    fontFamily: FONTS.mono,
    fontSize: 15,
    lineHeight: 24,
    color: COLORS.ink,
  },
  footerRow: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  meta: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 1,
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  saveBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.paperSurface,
    letterSpacing: 2,
    fontWeight: "700",
  },
  finishBtn: {
    marginTop: 20,
    paddingVertical: 14,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
  },
  finishBtnIdle: {
    backgroundColor: COLORS.red,
    borderColor: COLORS.redDark,
  },
  finishBtnActive: {
    backgroundColor: COLORS.paperSurface,
    borderColor: COLORS.ink,
  },
  finishBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.paperSurface,
    letterSpacing: 2,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  stampOverlay: {
    position: "absolute",
    top: "40%",
    alignSelf: "center",
    borderWidth: 4,
    borderColor: COLORS.red,
    paddingVertical: 16,
    paddingHorizontal: 28,
    backgroundColor: "transparent",
    alignItems: "center",
  },
  stampOverlayText: {
    fontFamily: FONTS.mono,
    fontSize: 40,
    letterSpacing: 6,
    fontWeight: "900",
    color: COLORS.red,
  },
  stampOverlayRule: {
    width: "72%",
    height: 2,
    backgroundColor: COLORS.red,
    marginVertical: 6,
    opacity: 0.7,
  },
  stampOverlaySub: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 3,
    color: COLORS.red,
    fontWeight: "700",
  },
});
