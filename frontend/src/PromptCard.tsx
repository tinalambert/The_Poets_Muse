import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, FONTS, CATEGORY_COLORS } from "./theme";
import type { Prompt } from "./api";
import { CATEGORY_LABELS } from "./api";

type Props = {
  prompt: Prompt;
  onSave?: () => void;
  onShare?: () => void;
  onDelete?: () => void;
  onWrite?: () => void;
  saved?: boolean;
  hasDraft?: boolean;
  testIDPrefix?: string;
};

export default function PromptCard({
  prompt,
  onSave,
  onShare,
  onDelete,
  onWrite,
  saved,
  hasDraft,
  testIDPrefix = "prompt",
}: Props) {
  const stampColor = CATEGORY_COLORS[prompt.category] || COLORS.red;
  return (
    <View style={styles.card} testID="poetry-prompt-card">
      {/* Red rotated stamp */}
      <View
        style={[
          styles.stamp,
          { borderColor: stampColor, transform: [{ rotate: "8deg" }] },
        ]}
      >
        <Text style={[styles.stampText, { color: stampColor }]}>
          {CATEGORY_LABELS[prompt.category]}
        </Text>
      </View>

      {/* Header line */}
      <Text style={styles.header}>— A REQUEST —</Text>

      {/* Persona */}
      <Text style={styles.persona}>From: {prompt.persona}</Text>

      {/* Perforation */}
      <View style={styles.perforation} />

      {/* Scenario */}
      <Text style={styles.scenario}>{prompt.scenario}</Text>

      {/* Perforation */}
      <View style={styles.perforation} />

      {/* Actions */}
      <View style={styles.actions}>
        {onWrite && (
          <TouchableOpacity
            style={[styles.actionBtn, styles.writeBtn]}
            onPress={onWrite}
            testID={`${testIDPrefix}-write-btn`}
            accessibilityLabel="Write a poem for this prompt"
          >
            <Ionicons
              name={hasDraft ? "create" : "create-outline"}
              size={20}
              color={COLORS.paperSurface}
            />
            <Text style={[styles.actionText, { color: COLORS.paperSurface }]}>
              {hasDraft ? "CONTINUE" : "WRITE"}
            </Text>
          </TouchableOpacity>
        )}
        {onSave && (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onSave}
            testID={`${testIDPrefix}-save-btn`}
            accessibilityLabel="Save to favorites"
          >
            <Ionicons
              name={saved ? "heart" : "heart-outline"}
              size={22}
              color={saved ? COLORS.red : COLORS.ink}
            />
            <Text style={styles.actionText}>{saved ? "SAVED" : "SAVE"}</Text>
          </TouchableOpacity>
        )}
        {onShare && (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onShare}
            testID={`${testIDPrefix}-share-btn`}
            accessibilityLabel="Copy or share prompt"
          >
            <Ionicons name="copy-outline" size={20} color={COLORS.ink} />
            <Text style={styles.actionText}>COPY</Text>
          </TouchableOpacity>
        )}
        {onDelete && (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onDelete}
            testID={`${testIDPrefix}-delete-btn`}
            accessibilityLabel="Remove"
          >
            <Ionicons name="trash-outline" size={20} color={COLORS.inkSoft} />
            <Text style={[styles.actionText, { color: COLORS.inkSoft }]}>
              REMOVE
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {prompt.source === "ai" && (
        <Text style={styles.sourceTag}>• fresh off the keys •</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.paperSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 24,
    paddingTop: 28,
    marginVertical: 8,
    // Paper shadow
    ...Platform.select({
      ios: {
        shadowColor: "#2D2B2A",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.15,
        shadowRadius: 16,
      },
      android: { elevation: 4 },
      web: {
        // @ts-ignore
        boxShadow: "0 12px 32px -10px rgba(45,43,42,0.2)",
      },
    }),
  },
  stamp: {
    position: "absolute",
    top: 14,
    right: 14,
    borderWidth: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    opacity: 0.85,
  },
  stampText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  header: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkSoft,
    letterSpacing: 3,
    marginBottom: 8,
  },
  persona: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.ink,
    letterSpacing: 0.5,
    fontWeight: "600",
  },
  perforation: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    marginVertical: 14,
  },
  scenario: {
    fontFamily: FONTS.mono,
    fontSize: 15,
    lineHeight: 24,
    color: COLORS.ink,
    textAlign: "left",
  },
  actions: {
    flexDirection: "row",
    gap: 16,
    flexWrap: "wrap",
    alignItems: "center",
  },
  writeBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
  },
  actionText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.ink,
    letterSpacing: 1.5,
    fontWeight: "600",
  },
  sourceTag: {
    marginTop: 10,
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkFaint,
    letterSpacing: 2,
    textAlign: "center",
    fontStyle: "italic",
  },
});
