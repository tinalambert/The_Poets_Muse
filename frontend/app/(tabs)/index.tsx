import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Animated,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { api, CATEGORIES, CATEGORY_LABELS, type Category, type Prompt } from "../../src/api";
import { COLORS, FONTS } from "../../src/theme";
import PromptCard from "../../src/PromptCard";

export default function GenerateScreen() {
  const [selected, setSelected] = useState<Category | "all">("all");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    api.favorites().then((favs) => {
      setSavedIds(new Set(favs.map((f) => f.id)));
    }).catch(() => {});
  }, []);

  const animateIn = () => {
    slide.setValue(0);
    Animated.timing(slide, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  };

  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    try {
      const p = await api.generate(selected === "all" ? null : selected);
      setPrompt(p);
      animateIn();
    } catch (e: any) {
      Alert.alert("Hmm", "Could not fetch a prompt. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!prompt) return;
    if (Platform.OS !== "web") {
      Haptics.selectionAsync().catch(() => {});
    }
    try {
      await api.saveFavorite(prompt);
      setSavedIds((prev) => new Set(prev).add(prompt.id));
    } catch {
      Alert.alert("Hmm", "Could not save this prompt.");
    }
  };

  const handleCopy = async () => {
    if (!prompt) return;
    const text = `From ${prompt.persona}:\n\n${prompt.scenario}`;
    await Clipboard.setStringAsync(text);
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    Alert.alert("Copied", "Prompt copied to your clipboard.");
  };

  const cardTransform = {
    opacity: slide,
    transform: [
      {
        translateY: slide.interpolate({
          inputRange: [0, 1],
          outputRange: [40, 0],
        }),
      },
    ],
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Masthead */}
        <View style={styles.masthead}>
          <Text style={styles.mastheadKicker}>— NO. 001 —</Text>
          <Text style={styles.mastheadTitle}>The Poet's Muse</Text>
          <Text style={styles.mastheadSub}>
            "What can I write for you about?"
          </Text>
          <View style={styles.doubleRule} />
        </View>

        {/* Category chips */}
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

        {/* Prompt area */}
        <View style={styles.cardWrap}>
          {prompt ? (
            <Animated.View style={cardTransform}>
              <PromptCard
                prompt={prompt}
                onSave={handleSave}
                onShare={handleCopy}
                saved={savedIds.has(prompt.id)}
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

        {/* Hero button */}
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
              <Ionicons
                name="create-outline"
                size={20}
                color={COLORS.paperSurface}
              />
              <Text style={styles.generateBtnText}>Give Me A Prompt</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.footnote}>
          * a stranger arrives • tap the key *
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  scroll: { paddingHorizontal: 20, paddingBottom: 48 },
  masthead: { alignItems: "center", paddingTop: 16, paddingBottom: 12 },
  mastheadKicker: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
    marginBottom: 6,
  },
  mastheadTitle: {
    fontFamily: FONTS.serif,
    fontSize: 34,
    color: COLORS.ink,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  mastheadSub: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.inkSoft,
    fontStyle: "italic",
    marginTop: 6,
  },
  doubleRule: {
    width: "80%",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.ink,
    height: 4,
    marginTop: 14,
  },
  sectionLabel: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 2.5,
    textTransform: "uppercase",
    marginTop: 22,
    marginBottom: 10,
  },
  chipRow: { gap: 8, paddingRight: 12 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "transparent",
  },
  chipActive: { backgroundColor: COLORS.ink },
  chipText: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.ink,
    letterSpacing: 1,
  },
  chipTextActive: { color: COLORS.paperSurface },
  cardWrap: { marginTop: 20, minHeight: 220 },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    backgroundColor: COLORS.paperSurface,
  },
  placeholderText: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.inkFaint,
    textAlign: "center",
    marginTop: 12,
    lineHeight: 20,
  },
  generateBtn: {
    marginTop: 28,
    backgroundColor: COLORS.red,
    paddingVertical: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.redDark,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.redDark,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 1,
        shadowRadius: 0,
      },
      android: { elevation: 6 },
      web: {
        // @ts-ignore
        boxShadow: `0 6px 0 0 ${COLORS.redDark}`,
      },
    }),
  },
  generateBtnBusy: { opacity: 0.85 },
  generateBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 15,
    color: COLORS.paperSurface,
    letterSpacing: 2.5,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  footnote: {
    textAlign: "center",
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkFaint,
    marginTop: 22,
    letterSpacing: 1.5,
    fontStyle: "italic",
  },
});
