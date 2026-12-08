export type BrandaProduct = {
  id: number;
  slug: string;
  name: string;
  category: string;
  pricePerSqm: number;
  shortDescription: string;
  description: string;
  applications: string[];
  materials: string[];
  colors: string[];
  features: string[];
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
  isFeatured?: boolean;
};

export const products: BrandaProduct[] = [
  {
    id: 1,
    slug: 'pvc-branda',
    name: 'PVC Branda',
    category: 'Endüstriyel Branda',
    pricePerSqm: 85,
    shortDescription: 'Su geçirmez, UV dayanımlı ve uzun ömürlü genel kullanım brandası.',
    description: 'PVC branda; depo, sundurma, açık alan kapatma, makine koruma, şantiye ve işletme çevreleme çözümleri için dengeli bir seçenektir. Brandan’da ölçünüze göre hazırlanır, kenarları güçlendirilir ve kuşgözü ya da kolon destek detaylarıyla üretime uygun hale getirilir.',
    applications: ['Depo ve sundurma kapatma', 'Makine ve ekipman koruma', 'Şantiye alanları', 'Kış bahçesi yan kapama'],
    materials: ['650 gr/m² PVC', '900 gr/m² ağır hizmet PVC', 'Alev yürümez opsiyon'],
    colors: ['#dc2626', '#0f766e', '#1d4ed8', '#111827', '#f8fafc'],
    features: ['Su geçirmez yüzey', 'UV ve rüzgâr dayanımı', 'Kaynaklı kenar güçlendirme', 'Kuşgözü / kolon destek seçeneği'],
    minWidth: 1,
    maxWidth: 12,
    minHeight: 1,
    maxHeight: 8,
    isFeatured: true,
  },
  {
    id: 2,
    slug: 'seffaf-branda',
    name: 'Şeffaf Branda',
    category: 'Kafe ve Bahçe Kapama',
    pricePerSqm: 110,
    shortDescription: 'Işığı kesmeden rüzgâr ve yağmura karşı koruma sağlayan şeffaf kapama çözümü.',
    description: 'Şeffaf branda; kafe, restoran, balkon, teras ve pergola alanlarında manzarayı kapatmadan konfor sağlar. Brandan üretim akışında fermuar, fitil, çıtçıt, kuşgözü ve renkli PVC çerçeve seçenekleriyle ölçünüze uygun hazırlanır.',
    applications: ['Kafe ve restoran kapama', 'Balkon ve teras koruma', 'Pergola yan kapama', 'Bahçe oturma alanları'],
    materials: ['0.50 mm şeffaf PVC', '0.80 mm kalın şeffaf PVC', 'Renkli PVC çerçeve'],
    colors: ['#f8fafc', '#e2e8f0', '#111827', '#dc2626'],
    features: ['Yüksek ışık geçirgenliği', 'Rüzgâr ve yağmur koruması', 'Fermuar/çıtçıt seçenekleri', 'Kolay temizlenebilir yüzey'],
    minWidth: 0.8,
    maxWidth: 8,
    minHeight: 0.8,
    maxHeight: 4,
    isFeatured: true,
  },
  {
    id: 3,
    slug: 'mesh-branda',
    name: 'Mesh Branda',
    category: 'Reklam ve Cephe',
    pricePerSqm: 95,
    shortDescription: 'Rüzgâr geçirgen dokusuyla cephe, iskele ve büyük ebat reklam uygulamaları için uygundur.',
    description: 'Mesh branda delikli dokusu sayesinde rüzgâr yükünü azaltır. İnşaat iskelesi, cephe giydirme, açık hava reklamı ve büyük görsel baskılar için tercih edilir. Brandan, baskılı veya baskısız üretimde geniş yüzeylerde okunabilir ve dayanıklı sonuçlara odaklanır.',
    applications: ['İskele cephe kaplama', 'Büyük ebat reklam', 'Etkinlik alanı giydirme', 'Şantiye çevreleme'],
    materials: ['Delikli mesh branda', 'UV baskıya uygun yüzey', 'Güçlendirilmiş kenar kaynak'],
    colors: ['#f97316', '#1d4ed8', '#111827', '#f8fafc'],
    features: ['Rüzgâr geçirgen yapı', 'Dijital baskıya uygun', 'Hafif ve dayanıklı', 'Geniş yüzeylerde stabil görünüm'],
    minWidth: 1,
    maxWidth: 30,
    minHeight: 1,
    maxHeight: 15,
  },
  {
    id: 4,
    slug: 'kamyon-brandasi',
    name: 'Kamyon ve Dorse Brandası',
    category: 'Araç Üstü Branda',
    pricePerSqm: 125,
    shortDescription: 'Nakliye araçları için yüksek mukavemetli, gergi sistemine uygun branda.',
    description: 'Kamyon ve dorse brandası; nakliye sırasında yükü yağmur, güneş ve yol şartlarından korumak için üretilir. Brandan’da kolon destek, kaynaklı birleşim, gergi lastiği ve bağlantı aparatları araç ölçüsüne göre planlanır.',
    applications: ['Kamyon kasası kapama', 'Dorse üstü branda', 'Pickup ve römork örtüsü', 'Yük koruma brandası'],
    materials: ['900 gr/m² ağır hizmet PVC', 'Kolon destekli kenar', 'Aşınma dirençli yüzey'],
    colors: ['#111827', '#dc2626', '#1d4ed8', '#16a34a'],
    features: ['Yüksek yırtılma dayanımı', 'Gergi aparatlarına uygun', 'Su ve güneş koruması', 'Araç ölçüsüne özel üretim'],
    minWidth: 1,
    maxWidth: 14,
    minHeight: 1,
    maxHeight: 5,
    isFeatured: true,
  },
  {
    id: 5,
    slug: 'golgelik-branda',
    name: 'Gölgelik Branda',
    category: 'Bahçe ve Gölgelendirme',
    pricePerSqm: 75,
    shortDescription: 'Bahçe, otopark ve açık alanlarda güneş kontrolü sağlayan ekonomik çözüm.',
    description: 'Gölgelik branda; yazlık alanlarda güneş etkisini azaltmak, otopark ve bahçe bölümlerinde konforlu gölge oluşturmak için hazırlanır. Brandan ölçüye göre üretimle kolay montaj, ekonomik kullanım ve düzenli görünüm sağlar.',
    applications: ['Bahçe gölgelendirme', 'Otopark gölgelik', 'Pergola üst örtü', 'Tarım ve sera alanları'],
    materials: ['Gölgelik file', 'PVC gölgelik kumaş', 'Kenar kolon destek'],
    colors: ['#15803d', '#0f766e', '#f59e0b', '#64748b'],
    features: ['Güneş kırıcı etki', 'Hafif ve pratik montaj', 'Ölçüye göre üretim', 'Ekonomik çözüm'],
    minWidth: 1,
    maxWidth: 20,
    minHeight: 1,
    maxHeight: 10,
  },
  {
    id: 6,
    slug: 'reklam-brandasi',
    name: 'Reklam Brandası',
    category: 'Baskılı Branda',
    pricePerSqm: 140,
    shortDescription: 'Mağaza, etkinlik ve cephe tanıtımı için baskılı özel branda üretimi.',
    description: 'Reklam brandası; kampanya, mağaza önü, cephe, fuar ve etkinlik alanlarında yüksek görünürlük sağlar. Brandan, logo, görsel ve metinlerinizi baskıya hazır hale getirerek dış mekâna uygun, okunabilir ve dayanıklı bir tanıtım yüzeyi oluşturur.',
    applications: ['Mağaza önü reklam', 'Cephe tanıtım brandası', 'Fuar ve etkinlik alanları', 'Kampanya duyuruları'],
    materials: ['Dijital baskı PVC', 'Mesh baskı', 'Laminasyon opsiyonu'],
    colors: ['#f97316', '#ef4444', '#2563eb', '#111827', '#f8fafc'],
    features: ['Canlı baskı renkleri', 'Dış mekâna uygun mürekkep', 'Kuşgözü ve kenar kaynak', 'Markaya özel tasarım'],
    minWidth: 0.5,
    maxWidth: 25,
    minHeight: 0.5,
    maxHeight: 12,
    isFeatured: true,
  },
];

export const categories = Array.from(new Set(products.map((product) => product.category)));

export const blogPosts = [
  {
    slug: 'branda-olcusu-nasil-alinir',
    title: 'Branda Ölçüsü Nasıl Alınır? Hatalı Siparişi Önleyen Pratik Rehber',
    excerpt: 'Genişlik, yükseklik, pay bırakma, kuşgözü aralığı ve montaj yönü gibi detaylarla doğru ölçü almanın püf noktaları.',
    date: '2026-04-29',
    readTime: '5 dk',
    tags: ['Ölçü Alma', 'Montaj', 'SEO Rehberi'],
  },
  {
    slug: 'pvc-mi-seffaf-branda-mi',
    title: 'PVC Branda mı Şeffaf Branda mı? Kullanım Alanına Göre Seçim',
    excerpt: 'Depo, kafe, balkon, kamyon ve reklam uygulamalarında hangi branda türünün daha verimli olduğunu karşılaştırdık.',
    date: '2026-04-29',
    readTime: '6 dk',
    tags: ['PVC Branda', 'Şeffaf Branda', 'Ürün Seçimi'],
  },
  {
    slug: 'branda-bakimi-ve-temizligi',
    title: 'Branda Bakımı ve Temizliği: Kullanım Ömrünü Uzatan 7 Öneri',
    excerpt: 'Brandanın renk, dikiş, kaynak ve yüzey kalitesini korumak için uygulanabilecek basit bakım önerileri.',
    date: '2026-04-29',
    readTime: '4 dk',
    tags: ['Bakım', 'Temizlik', 'Dayanıklılık'],
  },
  {
    slug: 'online-branda-tasarimi-ve-paytr-odeme',
    title: 'Online Branda Tasarımı ve Güvenli Ödeme Süreci Nasıl Çalışır?',
    excerpt: 'Brandan editöründe ölçü, renk ve yazı seçimini tamamlayıp PayTR altyapısıyla siparişe geçmenin temel adımları.',
    date: '2026-04-29',
    readTime: '5 dk',
    tags: ['Online Sipariş', 'PayTR', 'Brandan'],
  },
];

export const company = {
  name: 'Brandan',
  legalName: 'Brandan Branda ve Tente Sistemleri',
  domain: 'brandacim.com',
  phone: '+90 541 866 30 30',
  whatsapp: '905418663030',
  email: 'kurumsal@brandan.com.tr',
  address: 'Ankara / Türkiye',
  hours: 'Pazartesi - Cumartesi: 09:00 - 18:00',
  serviceAreas: ['İstanbul', 'Kocaeli', 'Tekirdağ', 'Türkiye geneli kargo'],
  sellingPoints: ['Özel ölçü üretim', 'Online tasarım editörü', 'PayTR güvenli ödeme', 'Türkiye geneli teslimat'],
};
