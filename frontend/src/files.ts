import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { notify } from "./dialog";

export const fileName = (title: string, ext: string) =>
  `${title.replace(/[\\/:*?"<>|]+/g, "").trim().replace(/\s+/g, "-") || "untitled"}.${ext}`;

/** Start a browser download. Web only. */
export function downloadUrl(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

/** Share a file already on the phone. */
export async function shareFile(uri: string, mimeType: string, dialogTitle: string) {
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType, dialogTitle });
  else notify("File ready", `Saved to: ${uri}`);
}

/** Download on web; save and open the share sheet on phones. */
export async function deliver(res: Response, name: string, mimeType: string, dialogTitle: string) {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(await res.blob());
    downloadUrl(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(new Uint8Array(await res.arrayBuffer()));
  await shareFile(file.uri, mimeType, dialogTitle);
}
