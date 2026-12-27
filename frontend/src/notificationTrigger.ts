export const CHANNEL_ID = "daily-muse";

// `type` is essential: without it, expo-notifications delivers once, immediately.
export const dailyTrigger = (hour: number, minute: number) => ({
  type: "daily" as const,
  hour,
  minute,
  channelId: CHANNEL_ID,
});
