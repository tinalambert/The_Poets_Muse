import React, { useRef, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useRouter, useFocusEffect } from "expo-router";
import { api, CATEGORIES, CATEGORY_LABELS, type Category, type Prompt } from "../../src/api";
import { errorText, notify } from "../../src/dialog";
import { COLORS, FONTS } from "../../src/theme";
import PromptCard from "../../src/PromptCard";

export default function GenerateScreen() {
  const router = useRouter();
  const [selected, setSelected] = useState<Category | "all">("all");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [streak, setStreak] = useState<{ current_streak: number; poems_written: number } | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const slide = useRef(new Animated.Value(0)).current;

  const refreshSidecar = useCallback(async () => {
    try {
      const [favs, s] = await Promise.all([api.favorites(), api.stats()]);
      setSavedIds(new Set(favs.map((f) => f.id)));
      setStreak({ current_streak: s.current_streak, poems_written: s.poems_written });
    } catch {
      // The streak chip shows a dash until this works; generating reports its own errors.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshSidecar();
      if (prompt) {
        api.getDraft(prompt.id).then((d) => setHasDraft(!!d.text?.trim())).catch(() => {});
      }
    }, [refreshSidecar, prompt])
  );

  const animateIn = () => {
    slide.setValue(0);
    Animated.timing(slide, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  };

  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const p = await api.generate(selected === "all" ? null : selected);
      setPrompt(p);
      setHasDraft(false);
      animateIn();
      refreshSidecar();
    } catch (e) {
      notify("Couldn't fetch a prompt", errorText(e));
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!prompt) return;
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
    try {
      await api.saveFavorite(prompt);
      setSavedIds((prev) => new Set(prev).add(prompt.id));
    } catch (e) { notify("Couldn't save", errorText(e)); }
  };

  const handleCopy = async () => {
    if (!prompt) return;
    await Clipboard.setStringAsync(`From ${prompt.persona}:\n\n${prompt.scenario}`);
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    notify("Copied", "Prompt copied to your clipboard.");
  };

  const handleWrite = () => {
    if (!prompt) return;
    router.push({
      pathname: "/draft/[id]",
      params: {
        id: prompt.id,
        persona: prompt.persona,
        scenario: prompt.scenario,
        category: prompt.category,
      },
    });
  };

  const cardTransform = {
    opacity: slide,
    transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Top row: streak + gear */}
        <View style={styles.topRow}>
          <View style={styles.streakChip} testID="streak-chip">
            <Ionicons name="flame" size={14} color={COLORS.red} />
            <Text style={styles.streakText}>
              {streak
                ? `${streak.current_streak} day${streak.current_streak === 1 ? "" : "s"} · ${streak.poems_written} written`
                : "—"}
            </Text>
          </View>
          <TouchableOpacity
            testID="open-settings-btn"
            onPress={() => router.push("/settings")}
            style={styles.gear}
          >
            <Ionicons name="settings-outline" size={20} color={COLORS.ink} />
          </TouchableOpacity>
        </View>

        {/* Masthead */}
        <View style={styles.masthead}>
          <Text style={styles.mastheadKicker}>— NO. 001 —</Text>
          <Text style={styles.mastheadTitle}>The Poet's Muse</Text>
          <Text style={styles.mastheadSub}>"What can I write for you about?"</Text>
          <View style={styles.doubleRule} />
        </View>

        <Text style={styles.sectionLabel}>Pick a Mood</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          testID="category-filter-scroll"
        >
          {CATEGORIES.map((c) => {
            const active = selected === c;
            return (
              <TouchableOpacity
                key={c}
                onPress={() => setSelected(c)}
                testID={`category-chip-${c}`}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {CATEGORY_LABELS[c]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.cardWrap}>
          {prompt ? (
            <Animated.View style={cardTransform}>
              <PromptCard
                prompt={prompt}
                onSave={handleSave}
                onShare={handleCopy}
                onWrite={handleWrite}
                saved={savedIds.has(prompt.id)}
                hasDraft={hasDraft}
                testIDPrefix="generated"
              />
            </Animated.View>
          ) : (
            <View style={styles.placeholder}>
              <Ionicons name="newspaper-outline" size={56} color={COLORS.inkFaint} />
              <Text style={styles.placeholderText}>
                A request will appear here.{"\n"}Press the key below.
              </Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[styles.generateBtn, loading && styles.generateBtnBusy]}
          onPress={handleGenerate}
          disabled={loading}
          testID="generate-prompt-button"
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.paperSurface} />
          ) : (
            <>
              <Ionicons name="create-outline" size={20} color={COLORS.paperSurface} />
              <Text style={styles.generateBtnText}>Give Me A Prompt</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.footnote}>* a stranger arrives • tap the key *</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  scroll: { paddingHorizontal: 20, paddingBottom: 48 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 8,
  },
  streakChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.paperSurface,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  streakText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.ink,
    letterSpacing: 1,
    fontWeight: "600",
  },
  gear: { padding: 6 },
  masthead: { alignItems: "center", paddingTop: 10, paddingBottom: 12 },
  mastheadKicker: {
    fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3, marginBottom: 6,
  },
  mastheadTitle: {
    fontFamily: FONTS.serif, fontSize: 34, color: COLORS.ink, fontWeight: "700", letterSpacing: -0.5,
  },
  mastheadSub: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.inkSoft, fontStyle: "italic", marginTop: 6,
  },
  doubleRule: {
    width: "80%", borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.ink, height: 4, marginTop: 14,
  },
  sectionLabel: {
    fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 2.5, textTransform: "uppercase", marginTop: 22, marginBottom: 10,
  },
  chipRow: { gap: 8, paddingRight: 12 },
  chip: {
    borderWidth: 1, borderColor: COLORS.ink, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: "transparent",
  },
  chipActive: { backgroundColor: COLORS.ink },
  chipText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink, letterSpacing: 1 },
  chipTextActive: { color: COLORS.paperSurface },
  cardWrap: { marginTop: 20, minHeight: 220 },
  placeholder: {
    alignItems: "center", justifyContent: "center", paddingVertical: 60,
    borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.border, backgroundColor: COLORS.paperSurface,
  },
  placeholderText: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.inkFaint, textAlign: "center", marginTop: 12, lineHeight: 20,
  },
  generateBtn: {
    marginTop: 28, backgroundColor: COLORS.red, paddingVertical: 18,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
    borderWidth: 1, borderColor: COLORS.redDark,
    ...Platform.select({
      ios: { shadowColor: COLORS.redDark, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 1, shadowRadius: 0 },
      android: { elevation: 6 },
      web: { boxShadow: `0 6px 0 0 ${COLORS.redDark}` } as any,
    }),
  },
  generateBtnBusy: { opacity: 0.85 },
  generateBtnText: {
    fontFamily: FONTS.mono, fontSize: 15, color: COLORS.paperSurface, letterSpacing: 2.5, fontWeight: "700", textTransform: "uppercase",
  },
  footnote: {
    textAlign: "center", fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkFaint, marginTop: 22, letterSpacing: 1.5, fontStyle: "italic",
  },
});
