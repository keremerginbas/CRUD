/** Firma bilgisi tek kaynaktan okunur: sayfalar, yapısal veri, llms.txt ve bildirimler bunu kullanır. */
export const SITE_URL = "https://brandan.com.tr";

export const company = {
  name: "Brandan",
  legalName: "Brandan Branda ve Tente Sistemleri",
  domain: "brandan.com.tr",
  url: SITE_URL,
  phone: "+90 541 866 30 30",
  phoneE164: "+905418663030",
  whatsapp: "905418663030",
  email: "info@brandan.com.tr",
  address: "Ankara / Türkiye",
  city: "Ankara",
  country: "TR",
  hours: "Pazartesi - Cumartesi: 09:00 - 18:00",
  serviceAreas: ["İstanbul", "Kocaeli", "Tekirdağ", "Türkiye geneli kargo"],
  sellingPoints: ["Özel ölçü üretim", "Online tasarım editörü", "PayTR güvenli ödeme", "Türkiye geneli teslimat"],
};

export const faqs: ReadonlyArray<readonly [question: string, answer: string]> = [
  ["Özel ölçü branda yapılır mı?", "Evet. Genişlik ve yükseklik bilgisine göre ölçüye özel tasarım ve üretim akışı planlanır."],
  ["Logo veya yazı ekleyebilir miyim?", "Evet. Tasarım editöründe yazı, renk ve logo alanlarını kullanarak ön izleme oluşturabilirsiniz."],
  ["Fiyat nasıl hesaplanır?", "Temel hesaplama m² üzerinden yapılır. Malzeme, baskı, kuşgözü ve kenar detayları fiyata etki edebilir."],
  ["Siparişten önce tasarımımı görebilir miyim?", "Evet. 3D ön izleme ile ölçü, renk, yazı ve logo detaylarını siparişten önce kontrol edebilirsiniz."],
];
