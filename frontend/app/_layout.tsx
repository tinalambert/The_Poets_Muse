import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="draft/[id]" />
        <Stack.Screen name="export/[id]" />
        <Stack.Screen name="chapbook" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="support" />
      </Stack>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
