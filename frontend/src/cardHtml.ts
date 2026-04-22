// HTML card renderer used for PDF exports (expo-print) and shared theming.

export type CardData = {
  persona?: string;
  scenario?: string;
  category?: string;
  categoryLabel?: string;
  poem: string;
  handle?: string;
  commissionUrl?: string;
  watermarkEnabled?: boolean;
};

const escapeHtml = (s: string) =>
  (s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const lineBreaks = (s: string) => escapeHtml(s).replace(/\n/g, "<br/>");

export const CATEGORY_STAMP_COLOR: Record<string, string> = {
  romantic: "#BA3228",
  grief: "#6A655F",
  whimsical: "#C98A2E",
  milestone: "#4A6B4E",
  oddly_specific: "#5B4A7A",
};

export function singleCardHtml(card: CardData, opts?: { pageSizeMm?: [number, number] }) {
  const [w, h] = opts?.pageSizeMm || [105, 148]; // A6 default
  const stamp = CATEGORY_STAMP_COLOR[card.category || ""] || "#BA3228";
  const showWatermark = !!(
    card.watermarkEnabled &&
    (card.handle || card.commissionUrl)
  );
  const watermarkText = [
    card.handle ? `@${card.handle}` : null,
    card.commissionUrl ? card.commissionUrl : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return `
  <html><head><meta charset="utf-8"/>
  <style>
    @page { size: ${w}mm ${h}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #F4F1EA; }
    body {
      font-family: "Courier Prime", "Courier New", Courier, monospace;
      color: #2D2B2A;
    }
    .page {
      width: ${w}mm; height: ${h}mm;
      box-sizing: border-box; padding: 10mm;
      background: #FCFAF8;
      display: flex; flex-direction: column;
    }
    .kicker { font-size: 8px; letter-spacing: 3px; color: #6A655F; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; }
    .stamp {
      border: 1.5px solid ${stamp};
      color: ${stamp};
      font-size: 7px; letter-spacing: 2px; font-weight: 700;
      padding: 2px 6px; transform: rotate(6deg); text-transform: uppercase;
      opacity: 0.9;
    }
    .persona { font-size: 10px; font-weight: 600; margin-top: 4mm; }
    .scenario { font-size: 10px; line-height: 1.45; margin-top: 2mm; }
    .rule { border-top: 1px dashed #D8D3C8; margin: 3mm 0; }
    .poem { font-size: 11px; line-height: 1.55; white-space: pre-wrap; flex: 1; }
    .footer { margin-top: auto; text-align: center; }
    .footerRule { border-top: 1px solid #2D2B2A; border-bottom: 1px solid #2D2B2A; height: 3px; margin-bottom: 2mm; }
    .sig { font-size: 7px; letter-spacing: 2.5px; color: #6A655F; text-transform: uppercase; }
    .watermark {
      margin-top: 2mm; font-size: 7px; letter-spacing: 1.8px;
      color: #BA3228; text-align: center; text-transform: uppercase;
    }
  </style></head>
  <body>
    <div class="page">
      <div class="header">
        <div class="kicker">— A STRANGER ASKED —</div>
        ${
          card.categoryLabel
            ? `<div class="stamp">${escapeHtml(card.categoryLabel)}</div>`
            : ""
        }
      </div>
      ${card.persona ? `<div class="persona">From: ${escapeHtml(card.persona)}</div>` : ""}
      ${card.scenario ? `<div class="scenario">${lineBreaks(card.scenario)}</div>` : ""}
      <div class="rule"></div>
      <div class="kicker">— I WROTE —</div>
      <div class="poem" style="margin-top:2mm;">${lineBreaks(card.poem || "(blank)")}</div>
      <div class="footer">
        <div class="footerRule"></div>
        <div class="sig">poet's muse · typed for you</div>
        ${showWatermark ? `<div class="watermark">commissioned by ${escapeHtml(watermarkText)}</div>` : ""}
      </div>
    </div>
  </body></html>
  `;
}

export function chapbookHtml(opts: {
  title: string;
  author: string;
  cards: CardData[];
  commissionUrl?: string;
  watermarkEnabled?: boolean;
}) {
  const { title, author, cards, commissionUrl, watermarkEnabled } = opts;
  const coverWatermark =
    watermarkEnabled && (author || commissionUrl)
      ? [author ? `@${author}` : null, commissionUrl]
          .filter(Boolean)
          .join(" · ")
      : "";

  const pageCss = `
    @page { size: A5; margin: 0; }
    html, body { margin: 0; padding: 0; background: #F4F1EA; color: #2D2B2A;
      font-family: "Courier Prime","Courier New",Courier,monospace; }
    .page { width: 148mm; height: 210mm; box-sizing: border-box; padding: 16mm 14mm;
      page-break-after: always; background: #FCFAF8; display:flex; flex-direction:column; }
    .page:last-child { page-break-after: auto; }
    .cover-title { font-family: Georgia, "Playfair Display", serif; font-size: 34px; font-weight: 700; text-align: center; margin-top: 40mm; }
    .cover-sub { font-size: 12px; letter-spacing: 4px; text-align: center; color: #6A655F; margin-top: 6mm; text-transform: uppercase; }
    .cover-author { font-size: 14px; text-align: center; margin-top: 40mm; }
    .cover-wm { font-size: 10px; letter-spacing: 1.8px; color: #BA3228; text-align: center; margin-top: 6mm; text-transform: uppercase; }
    .kicker { font-size: 9px; letter-spacing: 3px; color: #6A655F; }
    .persona { font-size: 11px; font-weight: 600; margin-top: 4mm; }
    .scenario { font-size: 11px; line-height: 1.5; margin-top: 2mm; }
    .rule { border-top: 1px dashed #D8D3C8; margin: 4mm 0; }
    .poem { font-size: 13px; line-height: 1.7; white-space: pre-wrap; flex: 1; }
    .foot { text-align: center; font-size: 8px; letter-spacing: 2.5px; color: #9A958D; margin-top: 6mm; text-transform: uppercase; }
  `;

  const coverPage = `
    <div class="page" style="justify-content:center;">
      <div class="cover-sub">— a chapbook —</div>
      <div class="cover-title">${escapeHtml(title)}</div>
      <div class="cover-author">by ${escapeHtml(author || "anonymous")}</div>
      ${coverWatermark ? `<div class="cover-wm">${escapeHtml(coverWatermark)}</div>` : ""}
    </div>
  `;

  const poemPages = cards
    .map(
      (c, i) => `
    <div class="page">
      <div class="kicker">— ${escapeHtml(c.categoryLabel || "a request").toUpperCase()} · ${String(
        i + 1
      ).padStart(2, "0")} —</div>
      ${c.persona ? `<div class="persona">From: ${escapeHtml(c.persona)}</div>` : ""}
      ${c.scenario ? `<div class="scenario">${lineBreaks(c.scenario)}</div>` : ""}
      <div class="rule"></div>
      <div class="poem">${lineBreaks(c.poem || "")}</div>
      <div class="foot">${escapeHtml(title)} · ${String(i + 1).padStart(2, "0")}</div>
    </div>
  `
    )
    .join("");

  return `<html><head><meta charset="utf-8"/><style>${pageCss}</style></head><body>${coverPage}${poemPages}</body></html>`;
}
