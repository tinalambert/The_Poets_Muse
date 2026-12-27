import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BackupStore } from "./draftSession";

const PREFIX = "muse.draft.backup.";

export const draftBackup = (id: string): BackupStore => ({
  read: async () => {
    const raw = await AsyncStorage.getItem(PREFIX + id);
    return raw ? JSON.parse(raw) : null;
  },
  write: (b) => AsyncStorage.setItem(PREFIX + id, JSON.stringify(b)),
  remove: () => AsyncStorage.removeItem(PREFIX + id),
});

export async function clearDraftBackups() {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
}
