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
import * as FileSystem from "expo-file-system";
import { api, CATEGORY_LABELS, type Prompt } from "../src/api";
import { COLORS, FONTS } from "../src/theme";
import { chapbookHtml, type CardData } from "../src/cardHtml";

type Row = {
  draft: {
    prompt_id: string;
    text: string;
    word_count: number;
    finished_at: string | null;
    prompt_snapshot?: Prompt | null;
  };
  prompt: Prompt | null;
};

export default function ChapbookScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<{
    handle: string;
    commission_url: string;
    watermark_enabled: boolean;
  }>({ handle: "", commission_url: "", watermark_enabled: false });
  const [title, setTitle] = useState("Letters from Strangers");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"pdf" | "docx" | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [completed, p] = await Promise.all([
        api.completed(),
        api.profile().catch(() => ({
          handle: "",
          commission_url: "",
          watermark_enabled: false,
        })),
      ]);
      setRows(completed as Row[]);
      setProfile(p as any);
      // pre-select all finished poems
      setSelected(new Set((completed as Row[]).slice(0, 20).map((r) => r.draft.prompt_id)));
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
    return rows
      .filter((r) => selected.has(r.draft.prompt_id))
      .map((r) => {
        const p = r.prompt || r.draft.prompt_snapshot;
        return {
          persona: p?.persona,
          scenario: p?.scenario,
          category: p?.category,
          categoryLabel: p ? CATEGORY_LABELS[p.category] : "A Request",
          poem: r.draft.text || "",
          handle: profile.handle,
          commissionUrl: profile.commission_url,
          watermarkEnabled: profile.watermark_enabled,
        };
      });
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

  const handleGenerateDocx = async () => {
    const picks = rows.filter((r) => selected.has(r.draft.prompt_id));
    if (picks.length === 0) {
      Alert.alert("Pick some poems", "Select at least one finished poem.");
      return;
    }
    try {
      setBusy("docx");
      const BASE = process.env.EXPO_PUBLIC_BACKEND_URL || "";
      const body = JSON.stringify({
        title: title.trim() || "A Chapbook",
        prompt_ids: picks.map((p) => p.draft.prompt_id),
      });
      if (Platform.OS === "web") {
        const res = await fetch(`${BASE}/api/chapbook/docx`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const url = (globalThis as any).URL.createObjectURL(blob);
        const a = (globalThis as any).document.createElement("a");
        a.href = url;
        a.download = `${(title.trim() || "chapbook").replace(/\s+/g, "-")}.docx`;
        a.click();
        (globalThis as any).URL.revokeObjectURL(url);
      } else {
        const target =
          (FileSystem as any).cacheDirectory +
          `${(title.trim() || "chapbook").replace(/\s+/g, "-")}.docx`;
        const { uri } = await FileSystem.uploadAsync(
          `${BASE}/api/chapbook/docx`,
          target,
          {} as any
        ).catch(async () => {
          // Fallback: fetch then write
          const res = await fetch(`${BASE}/api/chapbook/docx`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const b = await res.arrayBuffer();
          const b64 = btoa(
            new Uint8Array(b).reduce((s, c) => s + String.fromCharCode(c), "")
          );
          await FileSystem.writeAsStringAsync(target, b64, {
            encoding: (FileSystem as any).EncodingType.Base64,
          });
          return { uri: target };
        });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, {
            mimeType:
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            dialogTitle: "Share chapbook DOCX",
          });
        } else {
          Alert.alert("DOCX ready", `Saved to: ${uri}`);
        }
      }
    } catch (e: any) {
      Alert.alert("Couldn't make DOCX", e?.message ?? "Try again.");
    } finally {
      setBusy(null);
    }
  };

  const handleOrder = undefined; // removed: print-on-demand was dropped

  const count = selected.size;  return (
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
          Compile up to 20 of your finished poems into an A5 chapbook. Newest first, pre-selected.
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
            {selected.size} selected · {rows.length} finished poem{rows.length === 1 ? "" : "s"}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={COLORS.red} style={{ marginTop: 20 }} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty} testID="chapbook-empty">
            You haven't finished any poems yet. Tap MARK AS FINISHED on a draft and it will appear here.
          </Text>
        ) : (
          rows.map((r) => {
            const p = r.prompt || r.draft.prompt_snapshot;
            const on = selected.has(r.draft.prompt_id);
            return (
              <TouchableOpacity
                key={r.draft.prompt_id}
                onPress={() => toggle(r.draft.prompt_id)}
                style={[styles.row, on && styles.rowActive]}
                testID={`chapbook-row-${r.draft.prompt_id}`}
                activeOpacity={0.7}
              >
                <View style={[styles.check, on && styles.checkOn]}>
                  {on && <Ionicons name="checkmark" size={14} color={COLORS.paperSurface} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowPersona}>
                    {p?.persona || "A request"}
                  </Text>
                  <Text style={styles.rowScenario} numberOfLines={2}>
                    {r.draft.text}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {p ? CATEGORY_LABELS[p.category] : ""} · {r.draft.word_count} words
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
              <Text style={styles.actionText}>DOWNLOAD CHAPBOOK PDF</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.docxBtn]}
          onPress={handleGenerateDocx}
          disabled={busy !== null}
          testID="chapbook-docx-btn"
        >
          {busy === "docx" ? (
            <ActivityIndicator color={COLORS.ink} />
          ) : (
            <>
              <Ionicons name="document-outline" size={18} color={COLORS.ink} />
              <Text style={[styles.actionText, { color: COLORS.ink }]}>
                DOWNLOAD AS WORD (.DOCX)
              </Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.footnote}>
          * an A5 PDF, one cover + one page per poem *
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
  docxBtn: { backgroundColor: "transparent", borderWidth: 1, borderColor: COLORS.ink, marginTop: 10 },
  actionText: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.paperSurface, letterSpacing: 2, fontWeight: "700",
  },
  footnote: {
    marginTop: 14, fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft,
    textAlign: "center", letterSpacing: 1, fontStyle: "italic",
  },
});
