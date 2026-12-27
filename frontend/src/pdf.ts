import * as Print from "expo-print";
import { shareFile } from "./files";

export async function exportPdf(html: string, dialogTitle: string) {
  const { uri } = await Print.printToFileAsync({ html });
  await shareFile(uri, "application/pdf", dialogTitle);
}
