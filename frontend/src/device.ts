import AsyncStorage from "@react-native-async-storage/async-storage";

// The key is the only thing that links this device to its poems. The server issues it
// and keeps only a hash, so treat it like a password.
const KEY = "muse.device.key";
const VALID = /^[A-Za-z0-9_-]{32,128}$/;

let current: Promise<string> | null = null;

export function getDeviceKey(create: () => Promise<string>): Promise<string> {
  if (!current) {
    current = (async () => {
      const existing = await AsyncStorage.getItem(KEY);
      if (existing) return existing;
      const key = await create();
      await AsyncStorage.setItem(KEY, key);
      return key;
    })();
    current.catch(() => {
      current = null; // try again on the next request
    });
  }
  return current;
}

export async function switchDeviceKey(input: string) {
  const key = input.trim();
  if (!VALID.test(key)) throw new Error("That doesn't look like a poem key. Paste the whole key.");
  await AsyncStorage.setItem(KEY, key);
  current = Promise.resolve(key);
}
