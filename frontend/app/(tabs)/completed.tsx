import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { api, CATEGORY_LABELS, type Prompt } from "../../src/api";
import { COLORS, FONTS, CATEGORY_COLORS } from "../../src/theme";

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

export default function CompletedScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.completed();
      setRows(data as Row[]);
    } catch {}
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

  const openDraft = (r: Row) => {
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

  const fmtDate = (iso: string | null) => {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
    } catch {
      return "";
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>— PORTFOLIO —</Text>
          <Text style={styles.title}>Completed</Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push("/chapbook")}
          style={styles.chapBtn}
          testID="open-chapbook-btn"
        >
          <Ionicons name="book-outline" size={16} color={COLORS.paperSurface} />
          <Text style={styles.chapText}>CHAPBOOK</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={rows}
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
              {p ? (
                <Text style={styles.cardPersona}>From: {p.persona}</Text>
              ) : null}
              <View style={styles.perforation} />
              <Text style={styles.cardPoem} numberOfLines={6}>
                {item.draft.text}
              </Text>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty} testID="completed-empty">
            <Ionicons name="checkmark-done-outline" size={56} color={COLORS.inkFaint} />
            <Text style={styles.emptyTitle}>Nothing finished yet.</Text>
            <Text style={styles.emptyBody}>
              When a poem feels done, tap MARK AS FINISHED on its draft and it'll land here.
            </Text>
          </View>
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
  kicker: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3, marginBottom: 4 },
  title: { fontFamily: FONTS.serif, fontSize: 28, color: COLORS.ink, fontWeight: "700" },
  chapBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: COLORS.ink, paddingHorizontal: 12, paddingVertical: 8,
  },
  chapText: {
    fontFamily: FONTS.mono, fontSize: 11, color: COLORS.paperSurface, letterSpacing: 2, fontWeight: "700",
  },
  list: { padding: 20, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.paperSurface, borderWidth: 1, borderColor: COLORS.border,
    padding: 18,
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
