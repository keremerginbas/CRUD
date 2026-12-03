// Girişsiz açılan sayfaların (ilan paylaşımı /p, kartvizit /k, rapor /r) ortak iskeleti.
// Bu sayfalar sunucuda üretilir; içine konan HER değer esc() ile kaçırılmalıdır.
import QRCode from 'qrcode';

export const OFFICE_NAME = 'X Real Estate Beştepe';
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Yalnızca http(s), tel: ve mailto: bağlantıları (javascript: vb. engellenir)
export const safeHref = (v) => (/^(https?:\/\/[^\s<>"']+$|tel:\+?[0-9]+$|mailto:[^\s<>"']+$)/i.test(String(v ?? '')) ? String(v) : '#');
export const money = (n, deal) => (n == null ? '' : `${Number(n).toLocaleString('tr-TR')} ₺${deal === 'kiralik' ? ' / ay' : ''}`);
// "+905337436010" → "0533 743 60 10"
export const prettyPhone = (p) => {
  const d = String(p ?? '').replace(/\D/g, '').replace(/^90/, '0');
  if (/^0\d{10}$/.test(d)) return d.replace(/^(\d{4})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
  return /^444\d{4}$/.test(d) ? d.replace(/^(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3') : String(p ?? '');
};
// Kare kod (SVG metni; sayfaya doğrudan konur, dış kaynak gerektirmez)
export const qrSvg = (text) => QRCode.toString(String(text), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#24315d', light: '#ffffff' } });

const CSS = `
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:Inter,-apple-system,'Segoe UI',Roboto,sans-serif;background:#f3f5fa;color:#1c2333;line-height:1.5}
a{color:#3253d5}.wrap{max-width:860px;margin:0 auto;padding:16px}
.top{background:#24315d;color:#fff}.top .wrap{display:flex;align-items:center;gap:12px;padding:12px 16px}
.top img{height:28px}.top b{letter-spacing:.06em;font-size:15px}
.card{background:#fff;border:1px solid #e3e7f0;border-radius:16px;padding:18px;margin:14px 0}
h1{font-size:24px;line-height:1.25;margin:0 0 6px}h2{font-size:17px;margin:0 0 10px}
.muted{color:#667085}.price{font-size:26px;font-weight:800;color:#24315d}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.chip{background:#eef1fe;color:#2a4abf;border-radius:999px;padding:4px 12px;font-size:13px;font-weight:600}
.btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 18px;border-radius:999px;font-weight:700;text-decoration:none;border:1px solid #cfd6e6;color:#24315d;background:#fff;min-height:44px}
.btn.primary{background:#4063ef;border-color:#4063ef;color:#fff}.btn.wa{background:#1faa59;border-color:#1faa59;color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.grid img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;display:block}
.hero{width:100%;max-height:460px;object-fit:cover;border-radius:16px;display:block}
.row{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.avatar{width:72px;height:72px;border-radius:50%;object-fit:cover;background:#e3e7f0}
.qr{width:160px;height:160px}.qr svg{width:100%;height:100%;display:block}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #eef0f5}th{color:#667085;font-weight:600}
.scroll{overflow-x:auto}
.foot{color:#8a93a6;font-size:12px;text-align:center;padding:18px 16px 28px}
@media print{body{background:#fff}.noprint{display:none!important}.card{border:1px solid #ddd;break-inside:avoid}.top{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

// Tam sayfa: title düz metindir (burada kaçırılır); body ise ÇAĞIRANIN esc() ile hazırladığı HTML'dir
export function page({ title, description = '', body }) {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${description ? `<meta name="description" content="${esc(description)}">` : ''}
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><link rel="icon" href="/icon-192.png">
<style>${CSS}</style></head><body>
<div class="top"><div class="wrap"><img src="/logo-mark-white.png" alt="XRE"><b>X REAL ESTATE BEŞTEPE</b></div></div>
<div class="wrap">${body}</div>
<div class="foot">${esc(OFFICE_NAME)}</div></body></html>`;
}

// Sayfa cevabı: sıkı güvenlik başlıklarıyla (betik çalışmaz; yalnızca kendi görsellerimiz yüklenir)
export function sendPage(res, html, status = 200) {
  res.status(status).set({
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  }).send(html);
}
export const notFoundPage = (res) => sendPage(res, page({
  title: 'Sayfa bulunamadı',
  body: '<div class="card"><h1>Bu bağlantı artık geçerli değil</h1><p class="muted">Bağlantı kaldırılmış olabilir. Danışmanınızdan yeni bir bağlantı isteyebilirsiniz.</p></div>',
}), 404);
