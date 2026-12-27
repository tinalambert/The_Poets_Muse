import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { api, MAX_POEM_CHARS } from "../../src/api";
import { confirm, errorText, notify } from "../../src/dialog";
import { draftBackup } from "../../src/draftBackup";
import { DraftSession } from "../../src/draftSession";
import LoadError from "../../src/LoadError";
import { useGoBack } from "../../src/useGoBack";
import { COLORS, FONTS } from "../../src/theme";

export default function DraftScreen() {
  const { id, persona, scenario, category } = useLocalSearchParams<{
    id: string;
    persona?: string;
    scenario?: string;
    category?: string;
  }>();
  const router = useRouter();
  const goBack = useGoBack();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [leaving, setLeaving] = useState(false);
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

  const session = useMemo(
    () =>
      new DraftSession(
        { load: () => api.getDraft(id), save: (value) => api.saveDraft(id, value) },
        draftBackup(id)
      ),
    [id]
  );

  const save = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    try {
      const saved = await session.flush();
      if (saved) {
        setFinished(saved.finished); // clearing the text un-finishes a poem
        const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setStatus(session.dirty ? "typing…" : `saved ${time}`);
      }
    } catch (e) {
      setStatus("NOT SAVED · kept on this device");
      throw e;
    }
  }, [session]);

  const saveSoon = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    // A failed autosave shows in the status line; the text stays on this device.
    saveTimer.current = setTimeout(() => save().catch(() => {}), 800);
  }, [save]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { draft, restored, conflict } = await session.load();
      setFinished(draft.finished);
      if (conflict !== null) {
        const useMine = await confirm(
          "Unsaved writing found",
          "This device has writing that was never saved, but the saved poem has changed since. Replace the saved poem with the writing from this device?",
          "Replace"
        );
        if (useMine) session.edit(conflict);
        else await session.forgetBackup();
      }
      setText(session.text);
      if (restored) setStatus("restored unsaved writing");
      if (session.dirty) saveSoon();
    } catch (e) {
      setLoadError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [session, saveSoon]);

  useEffect(() => {
    load();
  }, [load]);

  const ready = !loading && !loadError;

  const handleChange = (v: string) => {
    setText(v);
    setStatus("typing…");
    session.edit(v);
    saveSoon();
  };

  const saveOrExplain = async (): Promise<boolean> => {
    try {
      await save();
      return true;
    } catch (e) {
      notify("Not saved yet", `${errorText(e)}\n\nYour writing is kept on this device.`);
      return false;
    }
  };

  const handleBack = async () => {
    setLeaving(true);
    try {
      await save();
      goBack();
    } catch (e) {
      const leave = await confirm(
        "Not saved yet",
        `${errorText(e)}\n\nYour writing is kept on this device and will be restored when you open this poem again. Leave anyway?`,
        "Leave"
      );
      if (leave) goBack();
    } finally {
      setLeaving(false);
    }
  };

  const handleToggleFinish = async () => {
    if (busyFinish) return;
    if (!finished && !text.trim()) {
      notify("Nothing to finish", "Write something first.");
      return;
    }
    setBusyFinish(true);
    try {
      if (!(await saveOrExplain())) return;
      if (finished) {
        await api.unfinishDraft(id);
        setFinished(false);
      } else {
        await api.finishDraft(id);
        setFinished(true);
        playFinishedStamp();
      }
    } catch (e) {
      notify("Couldn't update", errorText(e));
    } finally {
      setBusyFinish(false);
    }
  };

  const handleDelete = async () => {
    if (!(await confirm("Delete this poem?", "Your poem will be permanently deleted.", "Delete"))) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await session.close(); // so a late save cannot bring it back
    try {
      await api.deleteDraft(id);
      await session.forgetBackup();
      goBack();
    } catch (e) {
      session.reopen();
      notify("Couldn't delete", errorText(e));
    }
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(text);
    notify("Copied", "Your poem is on the clipboard.");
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
            onPress={handleBack}
            disabled={leaving}
            testID="draft-back-btn"
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.topKicker}>— THE DESK —</Text>
          <View style={styles.topRight}>
            <TouchableOpacity
              disabled={!ready}
              onPress={async () => {
                if (!(await saveOrExplain())) return;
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
            <TouchableOpacity onPress={handleCopy} disabled={!ready} testID="draft-copy-btn" style={styles.topIconBtn}>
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
          ) : loadError ? (
            <LoadError
              message={`Your poem couldn't be opened. It has not been changed.\n\n${loadError}`}
              onRetry={load}
            />
          ) : (
            <TextInput
              testID="draft-textarea"
              value={text}
              onChangeText={handleChange}
              multiline
              maxLength={MAX_POEM_CHARS}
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
              {status ? ` · ${status}` : ""}
            </Text>
            <TouchableOpacity
              onPress={saveOrExplain}
              disabled={!ready}
              style={styles.saveBtn}
              testID="draft-save-btn"
            >
              <Ionicons name="save-outline" size={16} color={COLORS.paperSurface} />
              <Text style={styles.saveBtnText}>SAVE</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={handleToggleFinish}
            disabled={busyFinish || !ready}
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

          {ready && (
            <TouchableOpacity onPress={handleDelete} testID="draft-delete-btn" style={styles.deleteBtn}>
              <Text style={styles.deleteText}>Delete this poem</Text>
            </TouchableOpacity>
          )}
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
  deleteBtn: { marginTop: 18, paddingVertical: 10, alignItems: "center" },
  deleteText: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkSoft,
    textDecorationLine: "underline",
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
