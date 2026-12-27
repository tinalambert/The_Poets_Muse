import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CHANNEL_ID, dailyTrigger } from "./notificationTrigger";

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

async function cancel(id: string | null) {
  if (id && Notifications) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
}

export async function scheduleDaily(prefs: NotifPrefs): Promise<void> {
  if (!(await isNotificationsSupported())) {
    throw new Error("Notifications aren't supported on web. Try the mobile app.");
  }
  if (Platform.OS === "android") {
    // Android needs the channel to exist before it will ask for permission or deliver.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Daily prompt",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") {
    throw new Error("Permission denied for notifications.");
  }
  const previous = await AsyncStorage.getItem(NOTIF_ID_KEY);
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: "A stranger is waiting.",
      body: "Someone wants a poem today. What can you write for them?",
      sound: true,
    },
    trigger: dailyTrigger(prefs.hour, prefs.minute),
  });
  // The new schedule exists, so it is now safe to drop the old one and remember this choice.
  await AsyncStorage.setItem(NOTIF_ID_KEY, id);
  await cancel(previous);
  await savePrefs(prefs);
}

/** Turn delivery off, keeping the chosen time. */
export async function disableDaily(prefs: NotifPrefs): Promise<void> {
  await cancel(await AsyncStorage.getItem(NOTIF_ID_KEY));
  await AsyncStorage.removeItem(NOTIF_ID_KEY);
  await savePrefs({ ...prefs, enabled: false });
}
