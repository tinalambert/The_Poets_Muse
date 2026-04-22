import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Alert,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ViewShot, { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import * as MediaLibrary from "expo-media-library";
import * as Print from "expo-print";
import * as WebBrowser from "expo-web-browser";
import { CATEGORY_LABELS, api } from "../../src/api";
import { COLORS, FONTS, CATEGORY_COLORS } from "../../src/theme";
import { singleCardHtml } from "../../src/cardHtml";

type Format = "portrait" | "square";

const { width: SCREEN_W } = Dimensions.get("window");
const CARD_MAX_W = Math.min(SCREEN_W - 40, 380);

export default function ExportScreen() {
  const { id, persona, scenario, category } = useLocalSearchParams<{
    id: string;
    persona?: string;
    scenario?: string;
    category?: string;
  }>();
  const router = useRouter();
  const shotRef = useRef<ViewShot | null>(null);
  const [poem, setPoem] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"share" | "save" | "pdf" | "order" | null>(null);
  const [format, setFormat] = useState<Format>("portrait");
  const [profile, setProfile] = useState<{
    handle: string;
    commission_url: string;
    watermark_enabled: boolean;
  }>({ handle: "", commission_url: "", watermark_enabled: false });

  useEffect(() => {
    if (!id) return;
    Promise.all([api.getDraft(id as string), api.profile().catch(() => null)])
      .then(([d, p]) => {
        setPoem(d.text || "");
        if (p) setProfile(p);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  const cardWidth = CARD_MAX_W;
  const cardHeight =
    format === "portrait" ? Math.round(cardWidth * 1.25) : cardWidth; // 4:5 or 1:1
  const stampColor = CATEGORY_COLORS[category || ""] || COLORS.red;

  const capture = async (): Promise<string> => {
    if (!shotRef.current) throw new Error("Preview not ready");
    const uri = await captureRef(shotRef, {
      format: "png",
      quality: 1,
      result: Platform.OS === "web" ? "data-uri" : "tmpfile",
      width: 1080,
      height: format === "portrait" ? 1350 : 1080,
    });
    return uri;
  };

  const handleShare = async () => {
    if (!poem.trim()) {
      Alert.alert("Nothing to share", "Write a poem first.");
      return;
    }
    try {
      setBusy("share");
      const uri = await capture();
      if (Platform.OS === "web") {
        const a = (globalThis as any).document.createElement("a");
        a.href = uri;
        a.download = `poets-muse-${id?.slice(0, 8) || "card"}.png`;
        a.click();
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "image/png",
          dialogTitle: "Share your typewriter poem",
        });
      } else {
        Alert.alert("Ready", `Image saved to: ${uri}`);
      }
    } catch (e: any) {
      Alert.alert("Couldn't export", e?.message ?? "Try again.");
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    if (Platform.OS === "web") {
      return handleShare(); // download on web
    }
    if (!poem.trim()) {
      Alert.alert("Nothing to save", "Write a poem first.");
      return;
    }
    try {
      setBusy("save");
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission needed", "Allow Photos access to save the card.");
        return;
      }
      const uri = await capture();
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert("Saved", "Your typewriter card is in your photo library.");
    } catch (e: any) {
      Alert.alert("Couldn't save", e?.message ?? "Try again.");
    } finally {
      setBusy(null);
    }
  };

  const handlePdf = async () => {
    if (!poem.trim()) {
      Alert.alert("Nothing to print", "Write a poem first.");
      return;
    }
    try {
      setBusy("pdf");
      const html = singleCardHtml({
        persona: persona as string,
        scenario: scenario as string,
        category: category as string,
        categoryLabel: CATEGORY_LABELS[(category as any) || "all"],
        poem,
        handle: profile.handle,
        commissionUrl: profile.commission_url,
        watermarkEnabled: profile.watermark_enabled,
      });
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      if (Platform.OS === "web") {
        const a = (globalThis as any).document.createElement("a");
        a.href = uri;
        a.download = `poets-muse-${(id as string)?.slice(0, 8) || "card"}.pdf`;
        a.click();
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: "Share PDF" });
      } else {
        Alert.alert("PDF ready", `Saved to: ${uri}`);
      }
    } catch (e: any) {
      Alert.alert("Couldn't make PDF", e?.message ?? "Try again.");
    } finally {
      setBusy(null);
    }
  };

  const handleOrder = async () => {
    if (!poem.trim()) {
      Alert.alert("Write first", "You need a poem before ordering a postcard.");
      return;
    }
    try {
      setBusy("order");
      const origin =
        Platform.OS === "web"
          ? (globalThis as any).location?.origin
          : process.env.EXPO_PUBLIC_BACKEND_URL || "";
      const res = await api.checkout({
        product_id: "postcard",
        origin_url: origin,
        prompt_ids: [id as string],
        note: (persona as string) || "",
      });
      if (Platform.OS === "web") {
        (globalThis as any).location.href = res.url;
      } else {
        await WebBrowser.openBrowserAsync(res.url);
      }
    } catch (e: any) {
      Alert.alert("Couldn't open checkout", e?.message ?? "Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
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
          ) : (
            <ViewShot
              ref={shotRef}
              options={{
                format: "png",
                quality: 1,
                width: 1080,
                height: format === "portrait" ? 1350 : 1080,
              }}
              style={{ width: cardWidth, height: cardHeight }}
            >
              <View
                style={[
                  styles.card,
                  { width: cardWidth, height: cardHeight },
                ]}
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
                      {CATEGORY_LABELS[(category as any) || "all"] || "PROMPT"}
                    </Text>
                  </View>
                </View>

                {persona ? <Text style={styles.cardPersona}>From: {persona}</Text> : null}
                {scenario ? (
                  <Text style={styles.cardScenario} numberOfLines={format === "square" ? 3 : 5}>
                    {scenario}
                  </Text>
                ) : null}

                <View style={styles.perforation} />

                <Text style={styles.cardKickerSmall}>— I WROTE —</Text>

                <Text
                  style={styles.cardPoem}
                  numberOfLines={format === "square" ? 8 : 14}
                >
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
            </ViewShot>
          )}
        </View>

        {!poem.trim() && !loading ? (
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

        {/* Print-on-demand */}
        <TouchableOpacity
          style={styles.orderBtn}
          onPress={handleOrder}
          disabled={busy !== null || loading}
          testID="export-order-btn"
        >
          {busy === "order" ? (
            <ActivityIndicator color={COLORS.paperSurface} />
          ) : (
            <>
              <Ionicons name="mail-outline" size={18} color={COLORS.paperSurface} />
              <Text style={styles.orderText}>
                ORDER PRINTED POSTCARD · $12
              </Text>
            </>
          )}
        </TouchableOpacity>
        <Text style={styles.orderNote}>
          Stripe Checkout · shipping collected at checkout · fulfillment MOCKED (wire Lob later)
        </Text>

        <Text style={styles.footnote}>* renders at 1080 × {format === "portrait" ? 1350 : 1080} *</Text>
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
    flex: 1,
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
  orderBtn: {
    marginTop: 18, backgroundColor: COLORS.ink, paddingVertical: 14, paddingHorizontal: 22,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, alignSelf: "stretch",
  },
  orderText: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.paperSurface, letterSpacing: 2, fontWeight: "700",
  },
  orderNote: {
    marginTop: 8, fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft,
    textAlign: "center", letterSpacing: 1, fontStyle: "italic",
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
