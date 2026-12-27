import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library";
import { api, categoryLabel, type Profile } from "../../src/api";
import { captureCard, CARD_PX } from "../../src/capture";
import { errorText, notify } from "../../src/dialog";
import { downloadUrl, shareFile } from "../../src/files";
import LoadError from "../../src/LoadError";
import { exportPdf } from "../../src/pdf";
import { useGoBack } from "../../src/useGoBack";
import { COLORS, FONTS, CATEGORY_COLORS } from "../../src/theme";
import { singleCardHtml } from "../../src/cardHtml";

type Format = "portrait" | "square";

export default function ExportScreen() {
  const { id, persona, scenario, category } = useLocalSearchParams<{
    id: string;
    persona?: string;
    scenario?: string;
    category?: string;
  }>();
  const goBack = useGoBack();
  const cardRef = useRef<View | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const [poem, setPoem] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [measured, setMeasured] = useState(0);
  const [busy, setBusy] = useState<"share" | "save" | "pdf" | null>(null);
  const [format, setFormat] = useState<Format>("portrait");
  const [profile, setProfile] = useState<Profile>({ handle: "", commission_url: "", watermark_enabled: false });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [draft, p] = await Promise.all([api.getDraft(id), api.profile()]);
      setPoem(draft.text);
      setProfile(p);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // The card starts at the chosen shape and grows if the poem needs more room.
  const target = format === "portrait" ? 1.25 : 1; // height ÷ width
  const cardWidth = Math.min(screenWidth - 40, 380);
  // Layout rounds to whole pixels, so ignore a difference of one.
  const aspect = measured > cardWidth * target + 1 ? measured / cardWidth : target;
  const label = categoryLabel(category);
  const stampColor = CATEGORY_COLORS[category || ""] || COLORS.red;
  const cardName = `poets-muse-${id?.slice(0, 8) || "card"}`;

  const run = async (kind: "share" | "save" | "pdf", failure: string, work: () => Promise<void>) => {
    if (!poem.trim()) {
      notify("Nothing to export", "Write a poem first.");
      return;
    }
    setBusy(kind);
    try {
      await work();
    } catch (e) {
      notify(failure, errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const handleShare = () =>
    run("share", "Couldn't export", async () => {
      const uri = await captureCard(cardRef, aspect);
      if (Platform.OS === "web") downloadUrl(uri, `${cardName}.png`);
      else await shareFile(uri, "image/png", "Share your typewriter poem");
    });

  const handleSave = () =>
    run("save", "Couldn't save", async () => {
      // true = add-only access: the app never asks to read the photo library
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status !== "granted") throw new Error("Allow Photos access to save the card.");
      await MediaLibrary.saveToLibraryAsync(await captureCard(cardRef, aspect));
      notify("Saved", "Your typewriter card is in your photo library.");
    });

  const handlePdf = () =>
    run("pdf", "Couldn't make PDF", () =>
      exportPdf(
        singleCardHtml({
          persona,
          scenario,
          category,
          categoryLabel: label,
          poem,
          handle: profile.handle,
          commissionUrl: profile.commission_url,
          watermarkEnabled: profile.watermark_enabled,
        }),
        "Share PDF"
      )
    );

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={goBack}
          style={styles.backBtn}
          testID="export-back-btn"
        >
          <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.topKicker}>— EXPORT —</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Format toggle */}
        <View style={styles.formatRow}>
          <TouchableOpacity
            testID="format-portrait"
            style={[styles.formatChip, format === "portrait" && styles.formatChipActive]}
            onPress={() => setFormat("portrait")}
          >
            <Ionicons
              name="phone-portrait-outline"
              size={14}
              color={format === "portrait" ? COLORS.paperSurface : COLORS.ink}
            />
            <Text
              style={[
                styles.formatText,
                format === "portrait" && styles.formatTextActive,
              ]}
            >
              STORY 4:5
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="format-square"
            style={[styles.formatChip, format === "square" && styles.formatChipActive]}
            onPress={() => setFormat("square")}
          >
            <Ionicons
              name="square-outline"
              size={14}
              color={format === "square" ? COLORS.paperSurface : COLORS.ink}
            />
            <Text
              style={[
                styles.formatText,
                format === "square" && styles.formatTextActive,
              ]}
            >
              POST 1:1
            </Text>
          </TouchableOpacity>
        </View>

        {/* Preview card */}
        <View style={styles.previewWrap} testID="export-preview">
          {loading ? (
            <ActivityIndicator color={COLORS.red} />
          ) : error ? (
            <LoadError message={error} onRetry={load} />
          ) : (
            <View
              ref={cardRef}
              collapsable={false}
              onLayout={(e) => setMeasured(e.nativeEvent.layout.height)}
              style={[styles.card, { width: cardWidth, minHeight: cardWidth * target }]}
            >
                {/* Header area */}
                <View style={styles.cardHeader}>
                  <Text style={styles.cardKicker}>— A STRANGER ASKED —</Text>
                  <View
                    style={[
                      styles.cardStamp,
                      { borderColor: stampColor, transform: [{ rotate: "6deg" }] },
                    ]}
                  >
                    <Text style={[styles.cardStampText, { color: stampColor }]}>
                      {label || "PROMPT"}
                    </Text>
                  </View>
                </View>

                {persona ? <Text style={styles.cardPersona}>From: {persona}</Text> : null}
                {scenario ? (
                  <Text style={styles.cardScenario}>
                    {scenario}
                  </Text>
                ) : null}

                <View style={styles.perforation} />

                <Text style={styles.cardKickerSmall}>— I WROTE —</Text>

                <Text style={styles.cardPoem} testID="export-poem">
                  {poem.trim() || "(your poem will appear here)"}
                </Text>

                {/* Footer */}
                <View style={styles.cardFooter}>
                  <View style={styles.footerRule} />
                  <Text style={styles.cardSign}>poet's muse · typed for you</Text>
                  {profile.watermark_enabled &&
                  (profile.handle || profile.commission_url) ? (
                    <Text style={styles.watermark} testID="export-watermark">
                      commissioned by{" "}
                      {profile.handle ? `@${profile.handle}` : ""}
                      {profile.handle && profile.commission_url ? " · " : ""}
                      {profile.commission_url}
                    </Text>
                  ) : null}
                </View>
            </View>
          )}
        </View>

        {!poem.trim() && !loading && !error ? (
          <Text style={styles.hint}>
            Write something on the draft screen first, then come back to export.
          </Text>
        ) : null}

        {/* Actions */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.primaryBtn]}
            onPress={handleShare}
            disabled={busy !== null || loading}
            testID="export-share-btn"
          >
            {busy === "share" ? (
              <ActivityIndicator color={COLORS.paperSurface} />
            ) : (
              <>
                <Ionicons name="share-outline" size={18} color={COLORS.paperSurface} />
                <Text style={styles.primaryText}>
                  {Platform.OS === "web" ? "DOWNLOAD" : "SHARE"}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {Platform.OS !== "web" && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.secondaryBtn]}
              onPress={handleSave}
              disabled={busy !== null || loading}
              testID="export-save-btn"
            >
              {busy === "save" ? (
                <ActivityIndicator color={COLORS.ink} />
              ) : (
                <>
                  <Ionicons name="download-outline" size={18} color={COLORS.ink} />
                  <Text style={styles.secondaryText}>SAVE TO PHOTOS</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.actionBtn, styles.secondaryBtn]}
            onPress={handlePdf}
            disabled={busy !== null || loading}
            testID="export-pdf-btn"
          >
            {busy === "pdf" ? (
              <ActivityIndicator color={COLORS.ink} />
            ) : (
              <>
                <Ionicons name="document-text-outline" size={18} color={COLORS.ink} />
                <Text style={styles.secondaryText}>PDF</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.footnote}>* renders at {CARD_PX} × {Math.round(CARD_PX * aspect)} *</Text>
        {aspect > target + 0.02 ? (
          <Text style={styles.footnote} testID="export-tall-note">
            {`Your poem needs more room than ${format === "portrait" ? "4:5" : "1:1"}, so the image is taller. Nothing is cut off.`}
          </Text>
        ) : null}
      </ScrollView>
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
  topKicker: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3 },
  scroll: { padding: 20, paddingBottom: 48, alignItems: "center" },
  formatRow: { flexDirection: "row", gap: 10, marginBottom: 20 },
  formatChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  formatChipActive: { backgroundColor: COLORS.ink },
  formatText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.ink,
    letterSpacing: 1.5,
    fontWeight: "700",
  },
  formatTextActive: { color: COLORS.paperSurface },
  previewWrap: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    ...Platform.select({
      ios: {
        shadowColor: "#2D2B2A",
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.22,
        shadowRadius: 24,
      },
      android: { elevation: 10 },
      web: { boxShadow: "0 18px 48px -12px rgba(45,43,42,0.3)" } as any,
    }),
  },
  card: {
    backgroundColor: COLORS.paperSurface,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  cardKicker: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
  },
  cardKickerSmall: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
    marginTop: 4,
    marginBottom: 10,
  },
  cardStamp: { borderWidth: 2, paddingHorizontal: 8, paddingVertical: 3, opacity: 0.9 },
  cardStampText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  cardPersona: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.ink,
    fontWeight: "600",
    marginTop: 10,
    letterSpacing: 0.5,
  },
  cardScenario: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.ink,
    lineHeight: 20,
    marginTop: 6,
  },
  perforation: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    marginVertical: 14,
  },
  cardPoem: {
    fontFamily: FONTS.mono,
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.ink,
    flexGrow: 1,
    flexShrink: 0,
  },
  cardFooter: { marginTop: 10 },
  footerRule: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.ink,
    height: 3,
    marginBottom: 6,
  },
  cardSign: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkSoft,
    letterSpacing: 2.5,
    textAlign: "center",
    textTransform: "uppercase",
  },
  watermark: {
    marginTop: 6, fontFamily: FONTS.mono, fontSize: 10, color: COLORS.red,
    letterSpacing: 1.5, textAlign: "center", textTransform: "uppercase",
  },
  hint: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkSoft,
    textAlign: "center",
    marginBottom: 14,
    fontStyle: "italic",
  },
  actionRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 6,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderWidth: 1,
  },
  primaryBtn: { backgroundColor: COLORS.red, borderColor: COLORS.redDark },
  secondaryBtn: { backgroundColor: "transparent", borderColor: COLORS.ink },
  primaryText: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.paperSurface,
    letterSpacing: 2,
    fontWeight: "700",
  },
  secondaryText: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.ink,
    letterSpacing: 2,
    fontWeight: "700",
  },
  footnote: {
    marginTop: 18,
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkFaint,
    letterSpacing: 1.5,
    fontStyle: "italic",
  },
});

