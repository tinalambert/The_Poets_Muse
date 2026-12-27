// expo-print can only print the current page on web, so print the poem from its own hidden frame.
// The browser's print window has a "Save as PDF" choice.
export function exportPdf(html: string, _dialogTitle: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.onload = () => {
      const w = frame.contentWindow;
      if (!w) return reject(new Error("Your browser blocked printing."));
      w.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 500));
      w.focus();
      w.print();
      resolve();
    };
    frame.srcdoc = `<!doctype html>${html}`;
    document.body.appendChild(frame);
  });
}
