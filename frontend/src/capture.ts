import type { RefObject } from "react";
import type { View } from "react-native";
import { captureRef } from "react-native-view-shot";

export const CARD_PX = 1080;

/** Turn the card into a PNG, 1080 pixels wide. `aspect` is height divided by width. */
export const captureCard = (ref: RefObject<View | null>, aspect: number): Promise<string> =>
  captureRef(ref, {
    format: "png",
    quality: 1,
    result: "tmpfile",
    width: CARD_PX,
    height: Math.round(CARD_PX * aspect),
  });
