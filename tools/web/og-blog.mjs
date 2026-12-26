// Blog yazıları için paylaşım görselleri (1200×630): her yazı ve dil için bir tane.
// Kullanım: node og-blog.mjs → ../../{orphion,rome}-pharma/assets/images/og/<yazı-id>-<tr|en>.jpg
// Yazı başlığı tools/blog/<marka>.json dosyasından okunur; yeni yazı eklenince yeniden çalıştırın.
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node-tools/node_modules/")("playwright");
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const b64 = (p) => readFileSync(p).toString("base64");
const font = (f) => `url(data:font/woff2;base64,${b64(path.join(here, "fonts", f))}) format("woff2")`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const BRANDS = {
  orphion: { dir: "orphion-pharma", logo: "orphion-logo-white.webp", ink: "#16213A", deep: "#0F1729", accent: "#FF914B", domain: "orphionpharma.com" },
  rome: { dir: "rome-pharma", logo: "rome-logo-white.webp", ink: "#0F2A40", deep: "#0A1E2F", accent: "#2DCE98", domain: "romepharma.com" },
};

function html(b, post, lang) {
  const logo = b64(path.join(repo, b.dir, "assets/images", b.logo));
  const title = post.title[lang];
  const size = title.length > 60 ? 58 : 66;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:G;src:${font("schibsted-normal-latin.woff2")};unicode-range:U+0000-00FF,U+2000-206F}
@font-face{font-family:G;src:${font("schibsted-normal-latin-ext.woff2")};unicode-range:U+0100-024F}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;font-family:G,sans-serif;color:#fff;
 background:radial-gradient(circle at 90% 8%,${b.accent}40,transparent 40%),radial-gradient(circle at 5% 105%,${b.accent}26,transparent 38%),linear-gradient(135deg,${b.ink},${b.deep})}
.wrap{position:absolute;inset:0;padding:60px 72px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;align-items:center}
.top img{height:74px}
.chip{font-size:20px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${b.deep};background:${b.accent};padding:9px 18px;border-radius:999px}
.cat{margin-top:auto;font-size:24px;font-weight:600;color:${b.accent}}
h1{font-weight:700;font-size:${size}px;line-height:1.08;letter-spacing:-.02em;max-width:1000px;margin-top:16px}
.bot{display:flex;justify-content:space-between;align-items:center;margin-top:36px;padding-top:24px;border-top:1.5px solid #ffffff26;font-size:23px;color:#ffffffc0}
.dom{font-weight:700;color:#fff}
</style></head><body><div class="wrap">
<div class="top"><img src="data:image/webp;base64,${logo}" alt=""><span class="chip">Blog</span></div>
<p class="cat">${esc(post.category[lang])}</p>
<h1>${esc(title)}</h1>
<div class="bot"><span>${lang === "tr" ? "Okumak için tıklayın" : "Read the article"}</span><span class="dom">${b.domain}</span></div>
</div></body></html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [key, b] of Object.entries(BRANDS)) {
  const posts = JSON.parse(readFileSync(path.join(here, "..", "blog", `${key}.json`), "utf8")).posts;
  const outDir = path.join(repo, b.dir, "assets/images/og");
  mkdirSync(outDir, { recursive: true });
  for (const post of posts) {
    for (const lang of ["tr", "en"]) {
      await page.setContent(html(b, post, lang), { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(outDir, `${post.id}-${lang}.jpg`), type: "jpeg", quality: 86 });
    }
  }
  console.log(key, posts.length * 2, "görsel");
}
await browser.close();
