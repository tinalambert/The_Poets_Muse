import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Alert,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useFocusEffect } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { api, CATEGORY_LABELS, type Prompt } from "../src/api";
import { COLORS, FONTS } from "../src/theme";
import { chapbookHtml, type CardData } from "../src/cardHtml";

export default function ChapbookScreen() {
  const router = useRouter();
  const [favs, setFavs] = useState<Prompt[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<{
    handle: string;
    commission_url: string;
    watermark_enabled: boolean;
  }>({ handle: "", commission_url: "", watermark_enabled: false });
  const [title, setTitle] = useState("Letters from Strangers");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"pdf" | "order" | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [favorites, p, allDrafts] = await Promise.all([
        api.favorites(),
        api.profile().catch(() => ({
          handle: "",
          commission_url: "",
          watermark_enabled: false,
        })),
        fetch(
          `${process.env.EXPO_PUBLIC_BACKEND_URL || ""}/api/drafts`
        ).then((r) => (r.ok ? r.json() : [])),
      ]);
      setFavs(favorites);
      setProfile(p as any);
      const map: Record<string, string> = {};
      (allDrafts || []).forEach((d: any) => {
        if (d.text && d.text.trim()) map[d.prompt_id] = d.text;
      });
      setDrafts(map);
      // pre-select every favorite that already has a written poem
      setSelected(new Set(favorites.filter((f) => map[f.id]).map((f) => f.id)));
    } catch {
      // noop
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => { load(); }, [load]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 20) next.add(id);
      else Alert.alert("Limit", "Max 20 poems per chapbook.");
      return next;
    });
  };

  const buildCards = (): CardData[] => {
    return favs
      .filter((f) => selected.has(f.id))
      .map((f) => ({
        persona: f.persona,
        scenario: f.scenario,
        category: f.category,
        categoryLabel: CATEGORY_LABELS[f.category],
        poem: drafts[f.id] || "",
        handle: profile.handle,
        commissionUrl: profile.commission_url,
        watermarkEnabled: profile.watermark_enabled,
      }));
  };

  const handleGeneratePdf = async () => {
    const cards = buildCards();
    if (cards.length === 0) {
      Alert.alert("Pick some poems", "Select at least one poem to compile.");
      return;
    }
    try {
      setBusy("pdf");
      const html = chapbookHtml({
        title: title.trim() || "A Chapbook",
        author: profile.handle || "anonymous",
        cards,
        commissionUrl: profile.commission_url,
        watermarkEnabled: profile.watermark_enabled,
      });
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      if (Platform.OS === "web") {
        const a = (globalThis as any).document.createElement("a");
        a.href = uri;
        a.download = `${(title.trim() || "chapbook").replace(/\s+/g, "-")}.pdf`;
        a.click();
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: "Share your chapbook",
        });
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
    const cards = buildCards();
    if (cards.length === 0) {
      Alert.alert("Pick some poems", "Select at least one poem first.");
      return;
    }
    try {
      setBusy("order");
      const origin =
        Platform.OS === "web"
          ? (globalThis as any).location?.origin
          : process.env.EXPO_PUBLIC_BACKEND_URL || "";
      const res = await api.checkout({
        product_id: "chapbook",
        origin_url: origin,
        prompt_ids: favs.filter((f) => selected.has(f.id)).map((f) => f.id),
        note: title.trim(),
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

  const count = selected.size;

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="chapbook-back-btn"
        >
          <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.topKicker}>— CHAPBOOK —</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Compile a Chapbook</Text>
        <Text style={styles.subtitle}>
          Select up to 20 poems from your favorites (those with a written draft are ticked by default).
        </Text>

        <Text style={styles.inputLabel}>Title</Text>
        <TextInput
          testID="chapbook-title-input"
          value={title}
          onChangeText={setTitle}
          placeholder="Letters from Strangers"
          placeholderTextColor={COLORS.inkFaint}
          style={styles.titleInput}
          maxLength={60}
        />

        <View style={styles.counter}>
          <Ionicons name="book-outline" size={14} color={COLORS.inkSoft} />
          <Text style={styles.counterText}>
            {count} selected · {Object.keys(drafts).length} poems written
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={COLORS.red} style={{ marginTop: 20 }} />
        ) : favs.length === 0 ? (
          <Text style={styles.empty} testID="chapbook-empty">
            You haven't saved any favorites yet. Tap a heart on a prompt to add it here.
          </Text>
        ) : (
          favs.map((f) => {
            const has = !!drafts[f.id];
            const on = selected.has(f.id);
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => toggle(f.id)}
                style={[styles.row, on && styles.rowActive]}
                testID={`chapbook-row-${f.id}`}
                activeOpacity={0.7}
              >
                <View style={[styles.check, on && styles.checkOn]}>
                  {on && <Ionicons name="checkmark" size={14} color={COLORS.paperSurface} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowPersona}>{f.persona}</Text>
                  <Text style={styles.rowScenario} numberOfLines={2}>
                    {f.scenario}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {CATEGORY_LABELS[f.category]}
                    {has ? " · written" : " · unwritten"}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}

        <TouchableOpacity
          style={[styles.actionBtn, styles.pdfBtn]}
          onPress={handleGeneratePdf}
          disabled={busy !== null}
          testID="chapbook-pdf-btn"
        >
          {busy === "pdf" ? (
            <ActivityIndicator color={COLORS.paperSurface} />
          ) : (
            <>
              <Ionicons name="document-text-outline" size={18} color={COLORS.paperSurface} />
              <Text style={styles.actionText}>GENERATE PDF</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.orderBtn]}
          onPress={handleOrder}
          disabled={busy !== null}
          testID="chapbook-order-btn"
        >
          {busy === "order" ? (
            <ActivityIndicator color={COLORS.paperSurface} />
          ) : (
            <>
              <Ionicons name="mail-outline" size={18} color={COLORS.paperSurface} />
              <Text style={styles.actionText}>ORDER PRINTED CHAPBOOK · $38</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.footnote}>
          * Stripe Checkout · fulfillment MOCKED (wire Lulu xPress later) *
        </Text>
      </ScrollView>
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
  title: { fontFamily: FONTS.serif, fontSize: 26, color: COLORS.ink, fontWeight: "700" },
  subtitle: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.inkSoft, marginTop: 8, lineHeight: 20,
  },
  inputLabel: {
    fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft, letterSpacing: 2,
    textTransform: "uppercase", marginTop: 18, marginBottom: 6,
  },
  titleInput: {
    backgroundColor: COLORS.paperSurface, borderWidth: 1, borderColor: COLORS.border,
    paddingHorizontal: 12, paddingVertical: 12, fontFamily: FONTS.mono, fontSize: 15, color: COLORS.ink,
    ...Platform.select({ web: { outlineStyle: "none" } as any, default: {} }),
  },
  counter: {
    flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, marginBottom: 6,
  },
  counterText: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 1 },
  empty: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.inkSoft,
    textAlign: "center", paddingVertical: 40, fontStyle: "italic",
  },
  row: {
    flexDirection: "row", gap: 12, padding: 12, marginTop: 10,
    backgroundColor: COLORS.paperSurface, borderWidth: 1, borderColor: COLORS.border,
  },
  rowActive: { borderColor: COLORS.ink, borderWidth: 1.5 },
  check: {
    width: 22, height: 22, borderWidth: 1.5, borderColor: COLORS.ink,
    alignItems: "center", justifyContent: "center", marginTop: 2,
  },
  checkOn: { backgroundColor: COLORS.ink },
  rowPersona: { fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink, fontWeight: "600" },
  rowScenario: {
    fontFamily: FONTS.mono, fontSize: 12, color: COLORS.inkSoft, marginTop: 4, lineHeight: 18,
  },
  rowMeta: {
    marginTop: 6, fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkFaint, letterSpacing: 1.5, textTransform: "uppercase",
  },
  actionBtn: {
    marginTop: 20, paddingVertical: 14, paddingHorizontal: 22,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  pdfBtn: { backgroundColor: COLORS.ink },
  orderBtn: { backgroundColor: COLORS.red },
  actionText: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.paperSurface, letterSpacing: 2, fontWeight: "700",
  },
  footnote: {
    marginTop: 14, fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft,
    textAlign: "center", letterSpacing: 1, fontStyle: "italic",
  },
});
