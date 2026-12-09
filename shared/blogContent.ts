/**
 * Blog yazısı metnini güvenli, basit bloklara çevirir. Desteklenen biçim:
 *   "## Başlık", "### Alt başlık", "- madde", boş satırla ayrılmış paragraflar
 *   ve yalnızca site içi bağlantılar: [metin](/katalog/pvc-branda)
 * HTML hiçbir zaman yorumlanmaz; istemci ve sunucu aynı blokları basar.
 */
export type BlogInline = { text: string; href?: string };
export type BlogBlock =
  | { type: "h2" | "h3"; text: string }
  | { type: "p"; inlines: BlogInline[] }
  | { type: "ul"; items: BlogInline[][] };

const LINK = /\[([^\]\n]{1,120})\]\((\/[A-Za-z0-9\-_/]{0,200})\)/g;

export function parseInlines(text: string): BlogInline[] {
  const inlines: BlogInline[] = [];
  let last = 0;
  for (const match of Array.from(text.matchAll(LINK))) {
    const index = match.index ?? 0;
    if (index > last) inlines.push({ text: text.slice(last, index) });
    // Yalnızca "/" ile başlayan site içi yollar bağlantı olur; "//" dış adres sayılır.
    if (match[2].startsWith("//")) inlines.push({ text: match[1] });
    else inlines.push({ text: match[1], href: match[2] });
    last = index + match[0].length;
  }
  if (last < text.length) inlines.push({ text: text.slice(last) });
  // Kalın/italik işaretleri sade metne indirgenir.
  return inlines.map(inline => ({ ...inline, text: inline.text.replace(/\*\*|__/g, "") })).filter(inline => inline.text !== "");
}

export function parseBlogContent(content: string | null | undefined): BlogBlock[] {
  const blocks: BlogBlock[] = [];
  let paragraph: string[] = [];
  let list: BlogInline[][] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "p", inlines: parseInlines(paragraph.join(" ")) });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ type: "ul", items: list });
    list = [];
  };

  for (const raw of String(content ?? "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (line === "") {
      flushParagraph();
      flushList();
    } else if (/^#{2,3}\s+/.test(line)) {
      flushParagraph();
      flushList();
      const level = line.startsWith("###") ? "h3" : "h2";
      blocks.push({ type: level, text: line.replace(/^#{2,3}\s+/, "").replace(/\*\*|__/g, "") });
    } else if (/^[-*•]\s+/.test(line)) {
      flushParagraph();
      list.push(parseInlines(line.replace(/^[-*•]\s+/, "")));
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks.filter(block => (block.type === "p" ? block.inlines.length > 0 : true));
}

/** Düz metin: okuma süresi ve özet hesapları için. */
export function blogPlainText(content: string | null | undefined): string {
  return parseBlogContent(content)
    .map(block =>
      block.type === "ul"
        ? block.items.map(item => item.map(inline => inline.text).join("")).join(" ")
        : block.type === "p"
          ? block.inlines.map(inline => inline.text).join("")
          : block.text
    )
    .join(" ");
}
