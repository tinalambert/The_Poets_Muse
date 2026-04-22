import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "../src/api";
import { COLORS, FONTS } from "../src/theme";

type Status = "checking" | "paid" | "pending" | "expired" | "error";

export default function OrderSuccess() {
  const router = useRouter();
  const { session_id } = useLocalSearchParams<{ session_id?: string }>();
  const [status, setStatus] = useState<Status>("checking");
  const [attempts, setAttempts] = useState(0);
  const [info, setInfo] = useState<{
    amount: number;
    currency: string;
    product: string;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!session_id) {
      setStatus("error");
      return;
    }
    let cancelled = false;
    const MAX = 5;
    const poll = async (n: number) => {
      if (cancelled) return;
      try {
        const s = await api.orderStatus(session_id as string);
        if (cancelled) return;
        setInfo({
          amount: s.amount_total / 100,
          currency: s.currency,
          product: s.metadata?.product_id || "order",
        });
        if (s.payment_status === "paid") {
          setStatus("paid");
          return;
        }
        if (s.status === "error") {
          setStatus("error");
          return;
        }
        if (s.status === "expired") {
          setStatus("expired");
          return;
        }
        if (n >= MAX) {
          setStatus("pending");
          return;
        }
        setAttempts(n + 1);
        timer.current = setTimeout(() => poll(n + 1), 2000);
      } catch {
        setStatus("error");
      }
    };
    poll(0);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [session_id]);

  const title =
    status === "paid"
      ? "Order confirmed."
      : status === "pending"
      ? "Still processing..."
      : status === "expired"
      ? "Session expired."
      : status === "error"
      ? "Something went wrong."
      : "Confirming payment...";

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.body}>
        <Text style={styles.kicker}>— YOUR ORDER —</Text>
        <Text style={styles.title}>{title}</Text>

        {status === "checking" && (
          <>
            <ActivityIndicator color={COLORS.red} style={{ marginTop: 24 }} />
            <Text style={styles.help} testID="order-status-checking">
              Checking with Stripe... (attempt {attempts + 1}/6)
            </Text>
          </>
        )}

        {status === "paid" && (
          <View style={styles.card} testID="order-status-paid">
            <Ionicons name="checkmark-circle" size={56} color={COLORS.red} />
            {info && (
              <Text style={styles.amount}>
                ${info.amount.toFixed(2)} {info.currency?.toUpperCase()} · {info.product}
              </Text>
            )}
            <Text style={styles.body2}>
              Thank you. Your {info?.product === "chapbook" ? "chapbook" : "postcard"} is queued for print.
            </Text>
            <Text style={styles.mocked}>
              * fulfillment is currently MOCKED — wire Lob (postcards) / Lulu xPress (chapbooks) in server.py:fulfill_order_mock *
            </Text>
          </View>
        )}

        {(status === "pending" || status === "expired" || status === "error") && (
          <View
            style={styles.card}
            testID={
              status === "pending"
                ? "order-status-pending"
                : status === "expired"
                ? "order-status-expired"
                : "order-status-error"
            }
          >
            <Text style={styles.body2}>
              {status === "pending"
                ? "Payment is still processing. Check your email for confirmation."
                : status === "expired"
                ? "The checkout session expired. Try again."
                : "Could not verify the order. Please try again."}
            </Text>
          </View>
        )}

        <TouchableOpacity
          onPress={() => router.replace("/")}
          style={styles.homeBtn}
          testID="order-home-btn"
        >
          <Text style={styles.homeText}>BACK TO THE MUSE</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBase },
  body: { padding: 28, flex: 1, alignItems: "center" },
  kicker: {
    fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkSoft, letterSpacing: 3, marginTop: 28,
  },
  title: {
    fontFamily: FONTS.serif, fontSize: 30, color: COLORS.ink, fontWeight: "700", marginTop: 10, textAlign: "center",
  },
  help: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.inkSoft, marginTop: 12, textAlign: "center" },
  card: {
    marginTop: 28, padding: 24, backgroundColor: COLORS.paperSurface,
    borderWidth: 1, borderColor: COLORS.border, width: "100%", alignItems: "center",
  },
  amount: {
    fontFamily: FONTS.mono, fontSize: 18, color: COLORS.ink, fontWeight: "700", marginTop: 14, letterSpacing: 1.5,
  },
  body2: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.ink, marginTop: 12, textAlign: "center", lineHeight: 20,
  },
  mocked: {
    marginTop: 16, fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkSoft, letterSpacing: 1, textAlign: "center", fontStyle: "italic",
  },
  homeBtn: {
    marginTop: 36, backgroundColor: COLORS.ink, paddingVertical: 14, paddingHorizontal: 28,
  },
  homeText: {
    fontFamily: FONTS.mono, fontSize: 13, color: COLORS.paperSurface, letterSpacing: 2.5, fontWeight: "700",
  },
});
