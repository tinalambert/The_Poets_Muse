import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Use dynamic require so web bundles don't blow up if module missing in env
let Notifications: any = null;
try {
  Notifications = require("expo-notifications");
} catch {
  Notifications = null;
}

const KEY_ENABLED = "muse.notif.enabled";
const KEY_HOUR = "muse.notif.hour";
const KEY_MIN = "muse.notif.minute";
const NOTIF_ID_KEY = "muse.notif.id";

export type NotifPrefs = { enabled: boolean; hour: number; minute: number };

export async function loadPrefs(): Promise<NotifPrefs> {
  const [e, h, m] = await Promise.all([
    AsyncStorage.getItem(KEY_ENABLED),
    AsyncStorage.getItem(KEY_HOUR),
    AsyncStorage.getItem(KEY_MIN),
  ]);
  return {
    enabled: e === "1",
    hour: h ? parseInt(h, 10) : 9,
    minute: m ? parseInt(m, 10) : 0,
  };
}

async function savePrefs(p: NotifPrefs) {
  await Promise.all([
    AsyncStorage.setItem(KEY_ENABLED, p.enabled ? "1" : "0"),
    AsyncStorage.setItem(KEY_HOUR, String(p.hour)),
    AsyncStorage.setItem(KEY_MIN, String(p.minute)),
  ]);
}

export async function isNotificationsSupported(): Promise<boolean> {
  return Platform.OS !== "web" && !!Notifications;
}

async function cancelExisting() {
  if (!Notifications) return;
  const id = await AsyncStorage.getItem(NOTIF_ID_KEY);
  if (id) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {}
    await AsyncStorage.removeItem(NOTIF_ID_KEY);
  }
}

export async function scheduleDaily(prefs: NotifPrefs): Promise<string> {
  await savePrefs(prefs);
  if (!(await isNotificationsSupported())) {
    throw new Error("Notifications aren't supported on web. Try the mobile app.");
  }
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") {
    throw new Error("Permission denied for notifications.");
  }
  await cancelExisting();
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: "A stranger is waiting.",
      body: "Someone wants a poem today. What can you write for them?",
      sound: true,
    },
    trigger: {
      hour: prefs.hour,
      minute: prefs.minute,
      repeats: true,
      channelId: "daily-muse",
    },
  });
  await AsyncStorage.setItem(NOTIF_ID_KEY, id);
  return id;
}

export async function disableDaily() {
  await savePrefs({ enabled: false, hour: 9, minute: 0 });
  await cancelExisting();
}
