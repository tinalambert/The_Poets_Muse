import type { RefObject } from "react";
import type { View } from "react-native";
import html2canvas from "html2canvas";

export const CARD_PX = 1080;

// react-native-view-shot relies on findNodeHandle, which react-native-web no longer supports.
export async function captureCard(ref: RefObject<View | null>, aspect: number): Promise<string> {
  const node = ref.current as unknown as HTMLElement | null;
  if (!node) throw new Error("The preview isn't ready yet.");
  const canvas = await html2canvas(node, {
    scale: CARD_PX / node.getBoundingClientRect().width,
    logging: false,
  });
  // Trim rounding so the size is exact.
  const exact = document.createElement("canvas");
  exact.width = CARD_PX;
  exact.height = Math.round(CARD_PX * aspect);
  exact.getContext("2d")?.drawImage(canvas, 0, 0, exact.width, exact.height);
  return exact.toDataURL("image/png");
}
