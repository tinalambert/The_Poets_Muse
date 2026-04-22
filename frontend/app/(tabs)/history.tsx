import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { api, type Prompt } from "../../src/api";
import { COLORS, FONTS } from "../../src/theme";
import PromptCard from "../../src/PromptCard";

export default function HistoryScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Prompt[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [draftIds, setDraftIds] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [hist, favs, drafts] = await Promise.all([
        api.history(),
        api.favorites(),
        fetch(
          `${process.env.EXPO_PUBLIC_BACKEND_URL || ""}/api/drafts`
        ).then((r) => (r.ok ? r.json() : [])),
      ]);
      setItems(hist);
      setSavedIds(new Set(favs.map((f) => f.id)));
      setDraftIds(
        new Set(
          (drafts || [])
            .filter((d: any) => d.text && d.text.trim())
            .map((d: any) => d.prompt_id)
        )
      );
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

  const handleSave = async (p: Prompt) => {
    try {
      await api.saveFavorite(p);
      setSavedIds((prev) => new Set(prev).add(p.id));
    } catch {}
  };

  const handleCopy = async (p: Prompt) => {
    await Clipboard.setStringAsync(`From ${p.persona}:\n\n${p.scenario}`);
    if (Platform.OS === "web") Alert.alert("Copied", "Prompt copied.");
  };

  const handleDelete = async (id: string) => {
    await api.deleteHistory(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const handleClear = () => {
    Alert.alert("Clear History?", "This removes every past prompt.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          await api.clearHistory();
          setItems([]);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>— THE ARCHIVE —</Text>
          <Text style={styles.title}>History</Text>
        </View>
        {items.length > 0 && (
          <TouchableOpacity onPress={handleClear} testID="clear-history-btn">
            <Text style={styles.clearBtn}>CLEAR ALL</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        renderItem={({ item }) => (
          <PromptCard
            prompt={item}
            onSave={() => handleSave(item)}
            onShare={() => handleCopy(item)}
            onDelete={() => handleDelete(item.id)}
            onWrite={() =>
              router.push({
                pathname: "/draft/[id]",
                params: {
                  id: item.id,
                  persona: item.persona,
                  scenario: item.scenario,
                  category: item.category,
                },
              })
            }
            saved={savedIds.has(item.id)}
            hasDraft={draftIds.has(item.id)}
            testIDPrefix={`history-${item.id}`}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty} testID="history-empty">
            <Ionicons
              name="time-outline"
              size={56}
              color={COLORS.inkFaint}
            />
            <Text style={styles.emptyTitle}>Nothing typed yet.</Text>
            <Text style={styles.emptyBody}>
              Generate a prompt and it will pile up here, like carbon copies.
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
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  kicker: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
    marginBottom: 4,
  },
  title: {
    fontFamily: FONTS.serif,
    fontSize: 28,
    color: COLORS.ink,
    fontWeight: "700",
  },
  clearBtn: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.red,
    letterSpacing: 2,
    fontWeight: "700",
  },
  list: { padding: 20, paddingBottom: 40 },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
  },
  emptyTitle: {
    marginTop: 16,
    fontFamily: FONTS.serif,
    fontSize: 20,
    color: COLORS.ink,
  },
  emptyBody: {
    marginTop: 8,
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.inkSoft,
    textAlign: "center",
    paddingHorizontal: 40,
    lineHeight: 20,
  },
});
