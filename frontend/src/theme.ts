import { Platform } from "react-native";

export const COLORS = {
  paperBase: "#F4F1EA",
  paperSurface: "#FCFAF8",
  paperDark: "#E8E3D8",
  ink: "#2D2B2A",
  inkSoft: "#6A655F",
  inkFaint: "#9A958D",
  red: "#BA3228",
  redDark: "#8A211A",
  border: "#D8D3C8",
};

export const FONTS = {
  mono: Platform.select({
    ios: "Courier",
    android: "monospace",
    default: "Courier New, Courier, monospace",
  }) as string,
  serif: Platform.select({
    ios: "Georgia",
    android: "serif",
    default: "Georgia, serif",
  }) as string,
};

export const CATEGORY_COLORS: Record<string, string> = {
  romantic: "#BA3228",
  grief: "#6A655F",
  hope: "#C9A227",
  spiritual: "#3A5A6B",
  whimsical: "#C98A2E",
  milestone: "#4A6B4E",
  oddly_specific: "#5B4A7A",
};
