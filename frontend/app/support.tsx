import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { COLORS, FONTS } from "../src/theme";
import { useGoBack, useShowBack } from "../src/useGoBack";

// --- Edit these before shipping ---
const CONTACT_EMAIL = "info.discoveredearth@gmail.com";
const LEGAL_NAME = "Discovered Earth";
const RESPONSE_WINDOW = "within 2 business days";
// ----------------------------------

export default function SupportScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const canGoBack = useShowBack();

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.topBar}>
        {canGoBack ? (
          <TouchableOpacity
            onPress={goBack}
            style={styles.backBtn}
            testID="support-back-btn"
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 64 }} />
        )}
        <Text style={styles.topKicker}>— SUPPORT —</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} testID="support-scroll">
        <Text style={styles.title}>Support</Text>
        <Text style={styles.lede}>
          Hi. If something is broken, confusing, or just feels off in Poet's Muse,
          please write. I'd rather hear from you than not.
        </Text>

        <Section title="Email">
          <Text style={styles.body2}>
            The quickest way to reach us:
          </Text>
          <TouchableOpacity
            onPress={() =>
              Linking.openURL(
                `mailto:${CONTACT_EMAIL}?subject=Poet%27s%20Muse%20support`
              )
            }
            testID="support-email-link"
          >
            <Text style={styles.link}>{CONTACT_EMAIL}</Text>
          </TouchableOpacity>
          <Text style={styles.body2}>
            We typically reply {RESPONSE_WINDOW}. Please include your device
            model and iOS version so we can help faster.
          </Text>
        </Section>

        <Section title="Common questions">
          <Faq
            q="A prompt didn't generate. What happened?"
            a="The AI route occasionally fails. Tap GIVE ME A PROMPT again — the app will fall back to the curated library if the AI doesn't answer in time."
          />
          <Faq
            q="How do I start over on a finished poem?"
            a="Open the poem from the Completed tab. Tap FINISHED · TAP TO UNFINISH to turn it back into an editable draft."
          />
          <Faq
            q="Where do my finished poems live if I uninstall?"
            a="Local-only preferences (like your notification time) are gone, but your poems stay on our server under your private poem key. Before uninstalling, copy the key from Settings → Your Poem Key. After reinstalling, paste it there to get your poems back. We can't recover poems without the key."
          />
          <Faq
            q="The daily notification never fires."
            a="Notifications work in the iOS and Android apps, not on the web. Make sure notifications are enabled for Poet's Muse in iOS Settings."
          />
          <Faq
            q="My Word (.docx) chapbook won't open."
            a="Use Microsoft Word 2016+, Pages on Mac, or Google Docs. If it still errors, email us the file and we'll investigate."
          />
          <Faq
            q="How do I change my poet handle / commission URL?"
            a="Settings → Poet Signature. Blank the fields to remove the watermark entirely."
          />
        </Section>

        <Section title="Bug reports">
          <Text style={styles.body2}>
            Please include:
          </Text>
          <Bullet>A sentence describing what you expected vs. what happened.</Bullet>
          <Bullet>Your device model + iOS version (Settings → General → About).</Bullet>
          <Bullet>The app version (visible below).</Bullet>
          <Bullet>A screenshot if you can.</Bullet>
        </Section>

        <Section title="Privacy & data">
          <Text style={styles.body2}>
            See our full privacy policy for what we store. You can delete one poem from its writing screen, or everything from Settings.
          </Text>
          <TouchableOpacity
            onPress={() => router.push("/privacy")}
            testID="support-privacy-link"
          >
            <Text style={styles.link}>Privacy policy</Text>
          </TouchableOpacity>
        </Section>

        <Section title="Who we are">
          <Text style={styles.body2}>
            Poet's Muse is made by {LEGAL_NAME} in San Diego, California.
          </Text>
          <Text style={styles.body2}>
            This app was built for street-side typewriter poets, journalers,
            MFA students, grieving writers, joyful writers — anyone who wants
            a small daily door to walk through. Thank you for using it.
          </Text>
        </Section>

        <Text style={styles.version}>v {Constants.expoConfig?.version}</Text>
        <Text style={styles.footnote}>* paper, ink, your reply *</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.divider} />
      {children}
    </View>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.bulletText}>{children}</Text>
    </View>
  );
}

function Faq({ q, a }: { q: string; a: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.faqQ}>Q. {q}</Text>
      <Text style={styles.faqA}>{a}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  topBar: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  backBtn: { flexDirection: "row", alignItems: "center", width: 64 },
  backText: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink, marginLeft: 4 },
  topKicker: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3 },
  body: { padding: 22, paddingBottom: 60, maxWidth: 720, alignSelf: "center", width: "100%" },
  title: {
    fontFamily: FONTS.serif, fontSize: 32, fontWeight: "700",
    color: COLORS.ink, marginTop: 4, letterSpacing: -0.5,
  },
  lede: {
    fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink,
    lineHeight: 22, marginTop: 16, fontStyle: "italic",
  },
  sectionTitle: {
    fontFamily: FONTS.mono, fontSize: 12, color: COLORS.red,
    letterSpacing: 3, textTransform: "uppercase", fontWeight: "700",
  },
  divider: {
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.ink,
    height: 3, marginTop: 8, marginBottom: 14, width: "40%",
  },
  body2: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink,
    lineHeight: 22, marginBottom: 10,
  },
  link: {
    fontFamily: FONTS.mono, fontSize: 14, color: COLORS.red,
    textDecorationLine: "underline", marginBottom: 10, fontWeight: "700",
  },
  bulletRow: { flexDirection: "row", gap: 10, marginBottom: 6 },
  bulletDot: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.inkSoft, marginTop: 1 },
  bulletText: { flex: 1, fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink, lineHeight: 22 },
  faqQ: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink,
    fontWeight: "700", marginBottom: 4,
  },
  faqA: { fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink, lineHeight: 22 },
  version: {
    marginTop: 36, fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkFaint,
    textAlign: "center", letterSpacing: 1.5,
  },
  footnote: {
    marginTop: 8, fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkFaint,
    textAlign: "center", letterSpacing: 1.5, fontStyle: "italic",
  },
});
