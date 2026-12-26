'use strict';
const TR_SHIFT = 'ĞğŞşİıç';
const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXT = '^{}\\[~]|€';

/** Türkiye cep numarasını 5XXXXXXXXX biçimine çevirir; geçersizse null. */
function normalizePhone(value) {
  let d = String(value ?? '').replace(/\D/g, '');
  d = d.replace(/^00/, '');
  if (d.length >= 12 && d.startsWith('90')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^5\d{9}$/.test(d) ? d : null;
}

function cleanText(s) {
  return String(s ?? '').normalize('NFC').replace(/[âîûÂÎÛ]/g, (c) => 'aiuAIU'['âîûÂÎÛ'.indexOf(c)])
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\t/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/…/g, '...').replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').trim();
}

/** Yaklaşık SMS adedi. Türkçe'ye özgü harfler iki karakter sayılır. */
function smsInfo(text) {
  let length = 0, turkish = false;
  const unsupported = new Set();
  for (const ch of text) {
    if (TR_SHIFT.includes(ch)) { length += 2; turkish = true; }
    else if (GSM.includes(ch)) length += 1;
    else if (GSM_EXT.includes(ch)) length += 2;
    else unsupported.add(ch);
  }
  const [one, many] = turkish ? [155, 149] : [160, 153];
  return { length, turkish, segments: length <= one ? 1 : Math.ceil(length / many), unsupported: [...unsupported] };
}

/** Unicode gönderim: tek SMS 70, uzun mesajda parça başına 67 karakter. */
function ucs2Info(text) {
  const length = text.length;
  return { length, turkish: true, segments: length <= 70 ? 1 : Math.ceil(length / 67), unsupported: [...new Set(text.match(/\p{Surrogate}|[\u{10000}-\u{10ffff}]/gu) || [])] };
}

const key = (s) => String(s).trim().toLocaleLowerCase('tr');
const placeholders = (body) => [...body.matchAll(/\{([^{}]+)\}/g)].map((m) => key(m[1]));

function render(body, contact) {
  const vars = { ad: contact.name || '' };
  for (const [k, v] of Object.entries(contact.extra || {})) if (key(k) !== 'ad') vars[key(k)] = String(v);
  if (!placeholders(body).length) return body;
  return body.replace(/\{([^{}]+)\}/g, (_, k) => vars[key(k)] ?? '')
    .replace(/ +([,.!?])/g, '$1').replace(/ {2,}/g, ' ').trim();
}

/** Büyük/küçük harf ve ı/i farkını yok sayan karşılaştırma biçimi. */
const fold = (s) => key(s).replace(/i̇/g, 'i').replace(/ı/g, 'i');
const isOptOut = (s) => /^(ret|red|iptal|stop|dur)[.! ]*$/.test(fold(s));
const looksCommercial = (s) => /kampanya|f[iı]rsat|indirim|satilik|taksit|getirili|son gün|\btl\b|₺/.test(fold(s));

module.exports = { normalizePhone, cleanText, smsInfo, ucs2Info, placeholders, render, isOptOut, looksCommercial, key, fold };
