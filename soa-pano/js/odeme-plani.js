// Ödeme planı hesabı: peşinat ve tarihli ara ödemeler düşülür, kalan tutar eşit taksitlere bölünür.
// Vade farkı düz yöntemle hesaplanır (peşinat sonrası tutar × aylık oran × ay sayısı) ve ayrı gösterilir.
// Kuruş hassasiyetinde çalışır; yuvarlama farkı son taksite eklenir.
const kurus = v => Math.round(Number(v) * 100);
export function ayEkle(iso, ay) {
  const [y, a, g] = iso.split('-').map(Number), t = y * 12 + a - 1 + ay, yy = Math.floor(t / 12), aa = t % 12;
  const son = new Date(Date.UTC(yy, aa + 1, 0)).getUTCDate();
  return `${yy}-${String(aa + 1).padStart(2, '0')}-${String(Math.min(g, son)).padStart(2, '0')}`;
}
const TARIH = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Girdi: { bedel, pesinat, taksit, oran, baslangic, ilkTaksit?, ara?: [{ tarih, tutar }], sinir? } (tutarlar lira)
 * Dönen: { hata } ya da { vadeFarki, toplam, taksitTutari, araToplam, pesinatSonrasi,
 *   satirlar: [{ ad, tarih, taksit, ara, tutar, kalan }], kapasite: null | { uygun, enYuksek, acik, alternatifler: [{ ad, pesinat, taksit, taksitTutari }] } }
 * sinir: müşterinin bir ayda ödeyebileceği en yüksek tutar. Uygun değilse vade kendiliğinden uzatılmaz, yalnız alternatif önerilir.
 */
export function planHesapla({ bedel, pesinat = 0, taksit = 0, oran = 0, baslangic, ilkTaksit = '', ara = [], sinir = 0 }) {
  if (!(bedel > 0)) return { hata: 'Satış bedelini yazın.' };
  if (!(pesinat >= 0) || pesinat > bedel) return { hata: 'Peşinat satış bedelinden büyük olamaz.' };
  if (!Number.isInteger(taksit) || taksit < 0 || taksit > 240) return { hata: 'Taksit sayısı 0 ile 240 arasında olmalı.' };
  if (!(oran >= 0) || oran > 20) return { hata: 'Aylık vade farkı %0 ile %20 arasında olmalı.' };
  if (!TARIH.test(baslangic || '')) return { hata: 'Başlangıç tarihini seçin.' };
  if (ilkTaksit && (!TARIH.test(ilkTaksit) || ilkTaksit < baslangic)) return { hata: 'İlk taksit tarihi satış tarihinden önce olamaz.' };
  const A = (ara || []).filter(a => a && (a.tarih || a.tutar)); if (A.length > 24) return { hata: 'En çok 24 ara ödeme yazılabilir.' };
  for (const a of A) { if (!TARIH.test(a.tarih || '') || !(a.tutar > 0)) return { hata: 'Her ara ödemenin tarihini ve tutarını yazın.' }; if (a.tarih < baslangic) return { hata: 'Ara ödeme tarihi satış tarihinden önce olamaz.' }; }
  const P = kurus(pesinat), kalan = kurus(bedel) - P, araTop = A.reduce((t, a) => t + kurus(a.tutar), 0);
  if (!taksit && kalan - araTop > 0) return { hata: 'Taksit sayısını yazın.' };
  const fark = Math.round(kalan * oran / 100 * taksit), borc = kalan + fark, dagit = borc - araTop;
  if (dagit < 0) return { hata: 'Ara ödemelerin toplamı peşinat sonrası tutarı aşıyor.' };
  const duz = taksit ? Math.floor(dagit / taksit) : 0, vade = i => (ilkTaksit ? ayEkle(ilkTaksit, i) : ayEkle(baslangic, i + 1)), ay = t => t.slice(0, 7); // ayın 31'i kısa ayda kayıp sonraki aylara taşınmasın
  const l = []; for (let i = 0; i < taksit && dagit; i++) l.push({ ad: `${i + 1}. taksit`, tarih: vade(i), taksit: duz + (i === taksit - 1 ? dagit - duz * taksit : 0), ara: 0 });
  for (const a of A) { const s = l.find(x => ay(x.tarih) === ay(a.tarih)); if (s) s.ara += kurus(a.tutar); else l.push({ ad: 'Ara ödeme', tarih: a.tarih, taksit: 0, ara: kurus(a.tutar) }); } // aynı ayın taksiti ve ara ödemesi tek satırda
  l.sort((a, b) => (a.tarih < b.tarih ? -1 : a.tarih > b.tarih ? 1 : 0));
  let k = borc; const satirlar = l.map(x => { k -= x.taksit + x.ara; return { ad: x.ad, tarih: x.tarih, taksit: x.taksit / 100, ara: x.ara / 100, tutar: (x.taksit + x.ara) / 100, kalan: k / 100 }; });
  if (P) satirlar.unshift({ ad: 'Peşinat', tarih: baslangic, taksit: 0, ara: 0, tutar: P / 100, kalan: borc / 100, pesinat: true });
  let kapasite = null; const S = kurus(sinir || 0);
  if (S > 0 && taksit) {
    const aylik = l.map(x => x.taksit + x.ara), enYuksek = Math.max(0, ...aylik), acik = aylik.reduce((t, v) => t + Math.max(0, v - S), 0), alternatifler = [];
    if (acik > 0) { // ara ödemesiz iki yol: vadeyi uzatmak ya da peşinatı artırmak
      for (let n = taksit + 1; n <= 240; n++) { const b = kalan + Math.round(kalan * oran / 100 * n); if (Math.ceil(b / n) <= S) { alternatifler.push({ ad: 'Vadeyi uzat', pesinat: P / 100, taksit: n, taksitTutari: Math.floor(b / n) / 100 }); break; } }
      const yeniKalan = Math.floor(S * taksit / (1 + oran / 100 * taksit)), yeniP = kurus(bedel) - yeniKalan; if (yeniP > P && yeniP < kurus(bedel)) alternatifler.push({ ad: 'Peşinatı artır', pesinat: Math.ceil(yeniP / 100), taksit, taksitTutari: Math.floor((kurus(bedel) - Math.ceil(yeniP / 100) * 100) * (1 + oran / 100 * taksit) / taksit) / 100 });
    }
    kapasite = { uygun: acik === 0, enYuksek: enYuksek / 100, acik: acik / 100, alternatifler };
  }
  return { vadeFarki: fark / 100, toplam: (P + borc) / 100, taksitTutari: duz / 100, araToplam: araTop / 100, pesinatSonrasi: kalan / 100, satirlar, kapasite };
}
