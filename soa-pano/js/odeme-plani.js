// Ödeme planı hesabı (TR Invest'teki yöntem): düz vade farkı = vadeye kalan × aylık oran × ay sayısı.
// Kuruş hassasiyetinde hesaplanır; yuvarlama farkı son taksite eklenir.
const kurus = v => Math.round(Number(v) * 100);
export function ayEkle(iso, ay) {
  const [y, a, g] = iso.split('-').map(Number), t = y * 12 + a - 1 + ay, yy = Math.floor(t / 12), aa = t % 12;
  const son = new Date(Date.UTC(yy, aa + 1, 0)).getUTCDate();
  return `${yy}-${String(aa + 1).padStart(2, '0')}-${String(Math.min(g, son)).padStart(2, '0')}`;
}
// Dönen: { hata } ya da { vadeFarki, toplam, taksitTutari, satirlar: [{ ad, tarih, tutar }] }
export function planHesapla({ bedel, pesinat = 0, taksit = 0, oran = 0, baslangic }) {
  if (!(bedel > 0)) return { hata: 'Satış bedelini yazın.' };
  if (!(pesinat >= 0) || pesinat > bedel) return { hata: 'Peşinat satış bedelinden büyük olamaz.' };
  if (!Number.isInteger(taksit) || taksit < 0 || taksit > 240) return { hata: 'Taksit sayısı 0 ile 240 arasında olmalı.' };
  if (!(oran >= 0) || oran > 20) return { hata: 'Aylık vade farkı %0 ile %20 arasında olmalı.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baslangic || '')) return { hata: 'Başlangıç tarihini seçin.' };
  const kalan = kurus(bedel) - kurus(pesinat);
  if (!taksit && kalan) return { hata: 'Taksit sayısını yazın.' };
  const fark = Math.round(kalan * oran / 100 * taksit), borc = kalan + fark, duz = taksit ? Math.floor(borc / taksit) : 0;
  const satirlar = pesinat > 0 ? [{ ad: 'Peşinat', tarih: baslangic, tutar: kurus(pesinat) / 100 }] : [];
  if (borc) for (let i = 1; i <= taksit; i++) satirlar.push({ ad: `${i}. taksit`, tarih: ayEkle(baslangic, i), tutar: (duz + (i === taksit ? borc - duz * taksit : 0)) / 100 });
  return { vadeFarki: fark / 100, toplam: (kurus(pesinat) + borc) / 100, taksitTutari: duz / 100, satirlar };
}
