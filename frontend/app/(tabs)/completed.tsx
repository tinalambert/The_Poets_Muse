import React, { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import {
  api,
  CATEGORIES,
  CATEGORY_LABELS,
  type Category,
  type CompletedRow,
} from "../../src/api";
import { errorText, notify } from "../../src/dialog";
import LoadError from "../../src/LoadError";
import { deliver } from "../../src/files";
import { COLORS, FONTS, CATEGORY_COLORS } from "../../src/theme";

export default function CompletedScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<CompletedRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<Category | "all">("all");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.completed();
      setRows(data);
      setError(null);
      setLoaded(true);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const filtered = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((r) => {
      const p = r.prompt || r.draft.prompt_snapshot;
      return p?.category === filter;
    });
  }, [rows, filter]);

  const countsByCategory = useMemo(() => {
    const m: Record<string, number> = {};
    rows.forEach((r) => {
      const p = r.prompt || r.draft.prompt_snapshot;
      if (!p) return;
      m[p.category] = (m[p.category] || 0) + 1;
    });
    return m;
  }, [rows]);

  const openDraft = (r: CompletedRow) => {
    const p = r.prompt || r.draft.prompt_snapshot;
    router.push({
      pathname: "/draft/[id]",
      params: {
        id: r.draft.prompt_id,
        persona: p?.persona || "",
        scenario: p?.scenario || "",
        category: p?.category || "",
      },
    });
  };

  const handleExportZip = async () => {
    if (rows.length === 0) {
      notify("Nothing to export", "Finish a poem first.");
      return;
    }
    setBusy(true);
    try {
      const day = new Date().toISOString().slice(0, 10);
      await deliver(
        await api.portfolioZip(),
        `poets-muse-portfolio-${day}.zip`,
        "application/zip",
        "Export portfolio"
      );
    } catch (e) {
      notify("Couldn't export", errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const fmtDate = (iso: string | null) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString([], {
        month: "short", day: "numeric", year: "numeric",
      });
    } catch { return ""; }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>— PORTFOLIO —</Text>
          <Text style={styles.title}>Completed</Text>
        </View>
        <View style={styles.headerBtns}>
          <TouchableOpacity
            onPress={handleExportZip}
            style={[styles.btn, styles.btnGhost]}
            disabled={busy}
            testID="export-portfolio-btn"
          >
            {busy ? (
              <ActivityIndicator size="small" color={COLORS.ink} />
            ) : (
              <>
                <Ionicons name="archive-outline" size={14} color={COLORS.ink} />
                <Text style={styles.btnGhostText}>ZIP</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/chapbook")}
            style={[styles.btn, styles.btnSolid]}
            testID="open-chapbook-btn"
          >
            <Ionicons name="book-outline" size={14} color={COLORS.paperSurface} />
            <Text style={styles.btnSolidText}>CHAPBOOK</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Mood filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        style={styles.filterScroll}
        testID="completed-filter-scroll"
      >
        {CATEGORIES.map((c) => {
          const active = filter === c;
          const count = c === "all" ? rows.length : (countsByCategory[c] || 0);
          return (
            <TouchableOpacity
              key={c}
              onPress={() => setFilter(c)}
              style={[styles.chip, active && styles.chipActive]}
              testID={`completed-filter-${c}`}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {count > 0 ? `${CATEGORY_LABELS[c]} · ${count}` : CATEGORY_LABELS[c]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={filtered}
        keyExtractor={(r) => r.draft.prompt_id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item }) => {
          const p = item.prompt || item.draft.prompt_snapshot;
          const stampColor = p ? CATEGORY_COLORS[p.category] || COLORS.red : COLORS.red;
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => openDraft(item)}
              testID={`completed-row-${item.draft.prompt_id}`}
              activeOpacity={0.85}
            >
              <View style={styles.cardTop}>
                <Text style={styles.cardDate}>
                  {fmtDate(item.draft.finished_at)} · {item.draft.word_count} words
                </Text>
                {p ? (
                  <View style={[styles.stamp, { borderColor: stampColor }]}>
                    <Text style={[styles.stampText, { color: stampColor }]}>
                      {CATEGORY_LABELS[p.category]}
                    </Text>
                  </View>
                ) : null}
              </View>
              {p ? <Text style={styles.cardPersona}>From: {p.persona}</Text> : null}
              <View style={styles.perforation} />
              <Text style={styles.cardPoem} numberOfLines={6}>
                {item.draft.text}
              </Text>
            </TouchableOpacity>
          );
        }}
        ListHeaderComponent={error ? <LoadError message={error} onRetry={load} /> : null}
        ListEmptyComponent={
          error || !loaded ? null : (
            <View style={styles.empty} testID="completed-empty">
              <Ionicons name="checkmark-done-outline" size={56} color={COLORS.inkFaint} />
              <Text style={styles.emptyTitle}>
                {rows.length === 0 ? "Nothing finished yet." : "Nothing in this mood yet."}
              </Text>
              <Text style={styles.emptyBody}>
                {rows.length === 0
                  ? "When a poem feels done, tap MARK AS FINISHED on its draft and it'll land here."
                  : "Try a different mood filter."}
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  header: {
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
    flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end",
  },
  headerBtns: { flexDirection: "row", gap: 8 },
  kicker: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3, marginBottom: 4 },
  title: { fontFamily: FONTS.serif, fontSize: 28, color: COLORS.ink, fontWeight: "700" },
  btn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 10, paddingVertical: 8,
  },
  btnSolid: { backgroundColor: COLORS.ink },
  btnSolidText: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.paperSurface, letterSpacing: 1.8, fontWeight: "700" },
  btnGhost: { borderWidth: 1, borderColor: COLORS.ink, backgroundColor: "transparent" },
  btnGhostText: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.ink, letterSpacing: 1.8, fontWeight: "700" },
  filterScroll: { flexGrow: 0, maxHeight: 56 },
  filterRow: { gap: 8, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  chip: {
    borderWidth: 1, borderColor: COLORS.ink, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
  },
  chipActive: { backgroundColor: COLORS.ink },
  chipText: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.ink, letterSpacing: 1 },
  chipTextActive: { color: COLORS.paperSurface },
  list: { padding: 20, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.paperSurface, borderWidth: 1, borderColor: COLORS.border, padding: 18,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  cardDate: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft, letterSpacing: 1.5, textTransform: "uppercase" },
  stamp: { borderWidth: 1.5, paddingHorizontal: 6, paddingVertical: 2, opacity: 0.85, transform: [{ rotate: "4deg" }] },
  stampText: { fontFamily: FONTS.mono, fontSize: 9, letterSpacing: 1.5, fontWeight: "700", textTransform: "uppercase" },
  cardPersona: { marginTop: 8, fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink, fontWeight: "600" },
  perforation: { borderTopWidth: 1, borderStyle: "dashed", borderColor: COLORS.border, marginVertical: 12 },
  cardPoem: { fontFamily: FONTS.mono, fontSize: 13, lineHeight: 20, color: COLORS.ink },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 80 },
  emptyTitle: { marginTop: 16, fontFamily: FONTS.serif, fontSize: 20, color: COLORS.ink },
  emptyBody: {
    marginTop: 8, fontFamily: FONTS.mono, fontSize: 13, color: COLORS.inkSoft,
    textAlign: "center", paddingHorizontal: 40, lineHeight: 20,
  },
});
