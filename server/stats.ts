import crypto from "crypto";
import fs from "fs";
import path from "path";
import { ENV } from "./_core/env";

/**
 * Ziyaret istatistikleri. Çerez kullanılmaz, IP adresi saklanmaz: ziyaretçi,
 * yalnızca o güne ait tek yönlü bir özetle sayılır. Kayıtlar günlük dosyalara
 * satır satır eklenir; böylece birden fazla sunucu süreci aynı anda yazabilir
 * ve veritabanında değişiklik gerekmez.
 */

// Yüklemeler klasöründe durur: güncellemelerde silinmez, nokta ile başladığı için dışarıya sunulmaz.
const STATS_DIR = path.resolve(process.cwd(), "uploads", ".stats");
const KEEP_DAYS = 400;

const BOTS: Array<[RegExp, string]> = [
  [/Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google/i, "Google"],
  [/bingbot|BingPreview/i, "Bing"],
  [/YandexBot|YandexImages/i, "Yandex"],
  [/GPTBot|OAI-SearchBot|ChatGPT-User/i, "ChatGPT"],
  [/ClaudeBot|Claude-User|anthropic-ai/i, "Claude"],
  [/PerplexityBot|Perplexity-User/i, "Perplexity"],
  [/Applebot/i, "Apple"],
  [/DuckDuckBot/i, "DuckDuckGo"],
  [/facebookexternalhit|meta-externalagent|WhatsApp|Twitterbot|LinkedInBot|TelegramBot/i, "Sosyal medya önizleme"],
  [/bot\b|crawl|spider|slurp|headless|lighthouse|curl\/|wget|python-requests|axios|node-fetch|Go-http-client/i, "Diğer"],
];

/** Tanınan bir arama motoru / tarayıcı robotuysa adını döndürür. */
export function detectBot(userAgent: string | undefined): string | null {
  if (!userAgent) return "Diğer";
  for (const [pattern, name] of BOTS) if (pattern.test(userAgent)) return name;
  return null;
}

const SEARCH_ENGINES: Array<[RegExp, string]> = [
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)yandex\./, "Yandex"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
  [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)(instagram\.com|facebook\.com|fb\.com)$/, "Instagram / Facebook"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "X (Twitter)"],
  [/(^|\.)(wa\.me|whatsapp\.com)$/, "WhatsApp"],
];

/** Ziyaretin geldiği yeri okunur bir ada çevirir; site içi geçişler "" döner. */
export function classifyReferrer(referrer: string | undefined, ownHost: string): string {
  if (!referrer) return "Doğrudan";
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "Doğrudan";
  }
  const own = ownHost.toLowerCase().replace(/^www\./, "");
  if (!host || host === own || host.endsWith(`.${own}`)) return "";
  for (const [pattern, name] of SEARCH_ENGINES) if (pattern.test(host)) return name;
  return host.slice(0, 60);
}

/** Sayılacak sayfa yolunu temizler; yönetim ve API yolları sayılmaz. */
export function cleanPath(input: unknown): string | null {
  if (typeof input !== "string" || !input.startsWith("/") || input.length > 200) return null;
  const clean = input.split(/[?#]/)[0].replace(/[\t\n\r]/g, "").replace(/\/+$/, "") || "/";
  if (/^\/(yonetim|api|uploads|assets)(\/|$)/.test(clean)) return null;
  return clean;
}

export function visitorHash(ip: string, userAgent: string, day: string): string {
  return crypto.createHash("sha256").update(`${day}|${ip}|${userAgent}|${ENV.jwtSecret}`).digest("hex").slice(0, 12);
}

const today = () => new Date().toISOString().slice(0, 10);
const dayFile = (day: string) => path.join(STATS_DIR, `${day}.log`);

let lastCleanup = "";

async function append(fields: string[]) {
  const day = today();
  try {
    await fs.promises.mkdir(STATS_DIR, { recursive: true });
    await fs.promises.appendFile(dayFile(day), `${fields.map(field => field.replace(/[\t\n\r]/g, " ")).join("\t")}\n`);
    if (lastCleanup !== day) {
      lastCleanup = day;
      void removeOldFiles();
    }
  } catch (error) {
    console.error("[Stats]", error);
  }
}

async function removeOldFiles() {
  const limit = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const name of await fs.promises.readdir(STATS_DIR)) {
    if (/^\d{4}-\d{2}-\d{2}\.log$/.test(name) && name.slice(0, 10) < limit) {
      await fs.promises.unlink(path.join(STATS_DIR, name)).catch(() => undefined);
    }
  }
}

export function recordView(pagePath: string, source: string, visitor: string) {
  return append(["v", pagePath, source, visitor]);
}

export function recordBot(pagePath: string, bot: string) {
  return append(["b", pagePath, bot]);
}

type Count = { name: string; count: number };

export type TrafficStats = {
  days: Array<{ day: string; views: number; visitors: number; bots: number }>;
  totals: { views: number; visitors: number; bots: number; fromSearch: number };
  topPages: Count[];
  sources: Count[];
  bots: Count[];
  botPages: Count[];
};

const top = (map: Map<string, number>, limit: number): Count[] =>
  Array.from(map, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);

const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);

const SEARCH_NAMES = new Set(["Google", "Bing", "Yandex", "DuckDuckGo", "ChatGPT", "Perplexity", "Claude"]);

export async function getTrafficStats(dayCount = 30): Promise<TrafficStats> {
  const stats: TrafficStats = {
    days: [],
    totals: { views: 0, visitors: 0, bots: 0, fromSearch: 0 },
    topPages: [],
    sources: [],
    bots: [],
    botPages: [],
  };
  const pages = new Map<string, number>();
  const sources = new Map<string, number>();
  const bots = new Map<string, number>();
  const botPages = new Map<string, number>();

  for (let offset = dayCount - 1; offset >= 0; offset--) {
    const day = new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
    let text = "";
    try {
      text = await fs.promises.readFile(dayFile(day), "utf8");
    } catch {
      // O gün kayıt yok.
    }
    const visitors = new Set<string>();
    let views = 0;
    let botHits = 0;
    for (const line of text.split("\n")) {
      const [type, pagePath, third, fourth] = line.split("\t");
      if (type === "v" && pagePath) {
        views++;
        bump(pages, pagePath);
        if (fourth) visitors.add(fourth);
        // Kaynak yalnızca siteye girişte doludur; site içi geçişlerde boştur.
        if (third) {
          bump(sources, third);
          if (SEARCH_NAMES.has(third)) stats.totals.fromSearch++;
        }
      } else if (type === "b" && pagePath) {
        botHits++;
        bump(bots, third || "Diğer");
        if (third && third !== "Diğer" && third !== "Sosyal medya önizleme") bump(botPages, pagePath);
      }
    }
    stats.days.push({ day, views, visitors: visitors.size, bots: botHits });
    stats.totals.views += views;
    stats.totals.visitors += visitors.size;
    stats.totals.bots += botHits;
  }

  stats.topPages = top(pages, 10);
  stats.sources = top(sources, 10);
  stats.bots = top(bots, 10);
  stats.botPages = top(botPages, 8);
  return stats;
}
