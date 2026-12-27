import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";

/** Go back, or home when this page was opened directly from a link. */
export function useGoBack() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));
}

/** Whether to show Back on a page people may open from a link. Decided after the first
 *  render on web, because the pre-built HTML cannot know the visitor's history. */
export function useShowBack() {
  const [show, setShow] = useState(Platform.OS !== "web");
  useEffect(() => {
    if (Platform.OS === "web") setShow(window.history.length > 1);
  }, []);
  return show;
}
