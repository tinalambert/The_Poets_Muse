import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { COLORS, FONTS } from "./theme";

export default function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.box} testID="load-error" accessibilityRole="alert">
      <Text style={styles.text}>{message}</Text>
      <TouchableOpacity style={styles.btn} onPress={onRetry} testID="retry-btn" accessibilityRole="button">
        <Text style={styles.btnText}>TRY AGAIN</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 24, alignItems: "center", gap: 16 },
  text: { fontFamily: FONTS.mono, fontSize: 13, lineHeight: 20, color: COLORS.ink, textAlign: "center" },
  btn: { backgroundColor: COLORS.ink, paddingHorizontal: 18, paddingVertical: 10 },
  btnText: { fontFamily: FONTS.mono, fontSize: 12, letterSpacing: 2, fontWeight: "700", color: COLORS.paperSurface },
});
