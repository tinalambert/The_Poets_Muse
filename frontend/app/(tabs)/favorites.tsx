import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Platform,
  Alert,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { api, type Prompt } from "../../src/api";
import { COLORS, FONTS } from "../../src/theme";
import PromptCard from "../../src/PromptCard";

export default function FavoritesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Prompt[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const favs = await api.favorites();
      setItems(favs);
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

  const handleCopy = async (p: Prompt) => {
    await Clipboard.setStringAsync(`From ${p.persona}:\n\n${p.scenario}`);
    if (Platform.OS === "web") Alert.alert("Copied", "Prompt copied.");
  };

  const handleDelete = async (id: string) => {
    await api.deleteFavorite(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>— KEEPSAKES —</Text>
          <Text style={styles.title}>Favorites</Text>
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
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        renderItem={({ item }) => (
          <PromptCard
            prompt={item}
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
            testIDPrefix={`fav-${item.id}`}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty} testID="favorites-empty">
            <Ionicons name="heart-outline" size={56} color={COLORS.inkFaint} />
            <Text style={styles.emptyTitle}>No keepsakes yet.</Text>
            <Text style={styles.emptyBody}>
              Tap the heart on any prompt that stops you mid-sip.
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
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  chapBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.ink,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chapText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.paperSurface,
    letterSpacing: 2,
    fontWeight: "700",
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
