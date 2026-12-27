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
import { COLORS, FONTS } from "../src/theme";
import { useGoBack, useShowBack } from "../src/useGoBack";

// --- Edit these four constants before shipping to the App Store ---
const LAST_UPDATED = "December 26, 2026";
const CONTACT_EMAIL = "info.discoveredearth@gmail.com";
const LEGAL_NAME = "Discovered Earth";
const LEGAL_LOCATION = "San Diego, CA, USA";
// -----------------------------------------------------------------

export default function PrivacyPolicyScreen() {
  const goBack = useGoBack();
  const canGoBack = useShowBack();

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.topBar}>
        {canGoBack ? (
          <TouchableOpacity
            onPress={goBack}
            style={styles.backBtn}
            testID="privacy-back-btn"
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 64 }} />
        )}
        <Text style={styles.topKicker}>— PRIVACY —</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        testID="privacy-scroll"
      >
        <Text style={styles.title}>Privacy Policy</Text>
        <Text style={styles.updated}>Last updated: {LAST_UPDATED}</Text>

        <Text style={styles.lede}>
          Poet's Muse is a writing tool for typewriter poets. This policy
          explains what data the app handles and why.
        </Text>

        <Section title="What we don't collect">
          <Text style={styles.body2}>
            Poet's Muse does <Text style={styles.bold}>not</Text> collect:
          </Text>
          <Bullet>Your name, email, phone number, or age.</Bullet>
          <Bullet>Your location.</Bullet>
          <Bullet>Your contacts, photos, microphone, or camera feed.</Bullet>
          <Bullet>Analytics, advertising identifiers, or crash telemetry tied to you.</Bullet>
          <Bullet>Any social graph, friends list, or behavioral profile.</Bullet>
        </Section>

        <Section title="What we do store">
          <Text style={styles.body2}>
            1. <Text style={styles.bold}>Your writing</Text> — prompts you generate,
            favorites, drafts, and poems marked finished. Stored on our server under
            a random key created for your device. We keep only a scrambled
            (hashed) form of that key. Copy the key from Settings to reach your
            poems on a new device.
          </Text>
          <Text style={styles.body2}>
            2. <Text style={styles.bold}>Your optional poet signature</Text> — the
            handle and website URL you enter in Settings, so the optional
            watermark on your exports can include them. Leave them blank at any
            time to disable.
          </Text>
          <Text style={styles.body2}>
            3. <Text style={styles.bold}>Local-only preferences</Text> — your
            daily-notification time, your key, and a temporary copy of writing
            that has not reached our server yet. These live only on your
            device.
          </Text>
          <Text style={styles.body2}>
            4. <Text style={styles.bold}>Standard server logs</Text> — request
            timestamps and IP addresses held briefly for abuse prevention.
            Not correlated to any user identity and rotated on a short cycle.
          </Text>
        </Section>

        <Section title="Third-party services">
          <Text style={styles.body2}>
            <Text style={styles.bold}>Hosting</Text> — our server
            runs on Render and our database on MongoDB Atlas. They store and
            process the data listed above for us.
          </Text>
          <Text style={[styles.body2, { marginTop: 10 }]}>
            <Text style={styles.bold}>Anthropic Claude</Text> — some prompts are
            written by Anthropic's AI model. We send it only the category you
            chose, never your poems or anything that identifies you.
          </Text>
          <TouchableOpacity
            onPress={() => Linking.openURL("https://www.anthropic.com/privacy")}
            testID="privacy-anthropic-link"
          >
            <Text style={styles.link}>anthropic.com/privacy</Text>
          </TouchableOpacity>

          <Text style={[styles.body2, { marginTop: 10 }]}>
            <Text style={styles.bold}>Apple services</Text> — if you save a card to
            Photos, the app writes a single image file to your iOS Photo Library
            using Apple's standard API. The app asks only for permission to add
            photos, and never reads your library.
          </Text>

          <Text style={[styles.body2, { marginTop: 10 }]}>
            No other third parties receive any of your data.
          </Text>
        </Section>

        <Section title="Data retention & deletion">
          <Bullet>
            Clearing the History tab deletes your prompt history. A poem you have
            written keeps its own copy of the request it answers.
          </Bullet>
          <Bullet>Removing a favorite deletes that favorite.</Bullet>
          <Bullet>
            “Delete this poem” on the writing screen deletes its text and any
            finished record.
          </Bullet>
          <Bullet>
            “Delete all my data” in Settings deletes everything we store under
            your key, straight away.
          </Bullet>
          <Bullet>
            Uninstalling removes what is stored on your device, including your
            key. It does not delete poems from our server, so delete your data
            first if you want it gone.
          </Bullet>
          <Bullet>
            We have no names or emails on file, so we cannot find your poems
            without your key.
          </Bullet>
        </Section>

        <Section title="Children">
          <Text style={styles.body2}>
            Poet's Muse is intended for users aged 4 and up. The content is
            written for adult readers of poetry but is not age-restricted. We
            do not knowingly collect any personally identifying data from
            children under 13.
          </Text>
        </Section>

        <Section title="Changes">
          <Text style={styles.body2}>
            If this policy changes, the "Last updated" date above will change
            and a note will appear in the next version's release notes on the
            App Store.
          </Text>
        </Section>

        <Section title="Contact">
          <Text style={styles.body2}>
            Questions, deletion requests, or anything else:
          </Text>
          <TouchableOpacity
            onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}
            testID="privacy-contact-link"
          >
            <Text style={styles.link}>{CONTACT_EMAIL}</Text>
          </TouchableOpacity>
          <Text style={[styles.body2, { marginTop: 10 }]}>{LEGAL_NAME}</Text>
          <Text style={styles.body2}>{LEGAL_LOCATION}</Text>
        </Section>

        <Text style={styles.footnote}>* paper, ink, nothing more *</Text>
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
  updated: {
    fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft,
    letterSpacing: 1.5, textTransform: "uppercase", marginTop: 6,
  },
  lede: {
    fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink,
    lineHeight: 22, marginTop: 20, fontStyle: "italic",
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
  bold: { fontWeight: "700" },
  link: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.red,
    textDecorationLine: "underline", marginBottom: 6,
  },
  bulletRow: { flexDirection: "row", gap: 10, marginBottom: 6 },
  bulletDot: {
    fontFamily: FONTS.mono, fontSize: 14, color: COLORS.inkSoft, marginTop: 1,
  },
  bulletText: {
    flex: 1, fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink, lineHeight: 22,
  },
  footnote: {
    marginTop: 40, fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkFaint,
    textAlign: "center", letterSpacing: 1.5, fontStyle: "italic",
  },
});
