// XRE proje SMS serilerini Bitrix statüleriyle kurar/günceller ve durdurma statülerini ayarlar.
// Mesajlar Erccell SMS üslubunda (Türkçe karaktersiz) ve 1-3-5-10-15-30. günlerde, saat 10:30'da gider.
// Kullanım: npm run kurulum   (tekrar çalıştırılabilir)
//  - Listedeki kampanya yoksa PASİF oluşturulur; varsa statüleri, proje adı ve mesajları güncellenir
//    (aktif/pasif durumuna dokunulmaz). Adımlar yerinde güncellenir: gönderilmiş mesajlar tekrar gitmez.
//  - RETIRED listesindeki kampanyalar kapatılır, devam eden serileri iptal edilir.
//  - Durdurma statülerine eksik olanlar eklenir (panelde eklenenler silinmez).
const { openDb } = require('../src/db');
const { setStopStages, getStopStages } = require('../src/bitrix');

const SITE = 'xreproject.com';
const TEL = '444 24 53';
const DAYS = [1, 3, 5, 10, 15, 30];

// Proje başvuru formları (olan projeler).
const FORM = {
  westPoint: 'https://form.xre.com.tr/west-point-form/',
  ankaport: 'https://form.xre.com.tr/ankaport/',
  izRoyal: 'https://form.xre.com.tr/iz-royal-basvuru-formu/',
};

// Ortak takip mesajları (10, 15, 30. gün).
const visit = (p, where = '') => `Merhaba, ${p} projesini yerinde gormek ister misiniz?${where} Size uygun bir gun icin randevu planlayalim. ${TEL} - XRE Project`;
const still = (p, offer) => `Merhaba, ${p} projesini hala degerlendiriyor musunuz? ${offer} icin sorularinizi yanitlayalim. ${TEL} - XRE`;
const final = (p) => `Merhaba, ${p} ile ilgili kararinizi verdiniz mi? Sorulariniz icin XRE Project danismanlari her zaman yaninizda. ${TEL}`;

const PROJECTS = [
  {
    name: 'West Point - Teşvik serisi',
    project: 'West Point',
    // REKLAM GELEN, POTANSİYEL, ARANDI, TEKRAR ARANICAK, ULAŞILAMAYANLAR
    stages: ['UC_3CG0TQ', 'UC_NHY7YX', 'UC_X6FF7P', 'UC_MHOK9H', 'UC_KUMN2T'],
    messages: [
      `Merhaba, XRE Project West Point'e ilginiz icin tesekkurler. 1+1 daireler 1.890.000 TL'den baslayan fiyatlarla. Basvuru: ${FORM.westPoint}`,
      `Merhaba, West Point: Cankaya Universitesi'ne 900 m, 35 m bulvar cephesi, yesil alan ve ic avlu. Bilgi icin: ${FORM.westPoint}`,
      `Merhaba, West Point 1+1 dairelerde fiyatlar 1.890.000 TL'den basliyor. Odeme planinizi birlikte belirleyelim: ${FORM.westPoint}`,
      `Merhaba, West Point'i yerinde gormek ister misiniz? Randevu icin formu doldurun: ${FORM.westPoint} veya ${TEL}`,
      `Merhaba, West Point'i hala degerlendiriyor musunuz? 1.890.000 TL'den baslayan 1+1 daireler icin: ${FORM.westPoint}`,
      `Merhaba, West Point ile ilgili kararinizi verdiniz mi? Sorulariniz icin: ${FORM.westPoint} veya ${TEL} - XRE Project`,
    ],
  },
  {
    name: 'Motto - Teşvik serisi',
    project: 'Motto Saraykent',
    stages: ['UC_7DXC14'], // MOTTO İÇİN GELEN
    messages: [
      `Merhaba, XRE Project Motto Saraykent'e ilginiz icin tesekkurler. 2+1 daireler 1.490.000 TL pesinatla, avantajli vade secenekleriyle. ${TEL}`,
      `Merhaba, Motto Saraykent: Sincan Saraycik, Uluc Ali Bulvari'nda 3 blok, 70,01 m2 2+1 daireler, cocuk oyun ve spor alani. ${SITE}`,
      `Merhaba, Motto Saraykent'te 1.490.000 TL pesinatla daire sahibi olabilirsiniz. Size uygun vade planini birlikte hesaplayalim. ${TEL} - XRE`,
      visit('Motto Saraykent'),
      still('Motto Saraykent', '1.490.000 TL pesinat ve vade secenekleri'),
      final('Motto Saraykent'),
    ],
  },
  {
    name: 'Ankaport Saray - Teşvik serisi',
    project: 'AnkaPort Saray',
    // ankaport reklam, HİSSE POTANSİYEL, HİSSE ARANIYOR, HİSSE TEKRAR ARANACAK, HİSSE ULAŞILAMADI
    stages: ['UC_0RQEPM', 'UC_91EBLI', 'UC_0T194T', 'UC_NSZY9X', 'UC_36TBZ8'],
    messages: [
      `Merhaba, XRE Project AnkaPort Saray'a ilginiz icin tesekkurler. 5 m2 AVM hissesi 750.000 yerine 675.000 TL. Basvuru: ${FORM.ankaport}`,
      `Merhaba, AnkaPort Saray 5 m2 AVM hissesinde %10 indirim: 750.000 TL yerine 675.000 TL. Basvuru formu: ${FORM.ankaport}`,
      `Merhaba, AnkaPort Saray ile Protokol Yolu'nda AVM ortagi olabilirsiniz. 5 m2 hisse 675.000 TL. Bilgi icin: ${FORM.ankaport}`,
      `Merhaba, AnkaPort Saray hakkinda detayli sunum ister misiniz? Randevu icin formu doldurun: ${FORM.ankaport} veya ${TEL}`,
      `Merhaba, AnkaPort Saray 5 m2 AVM hissesini hala degerlendiriyor musunuz? 675.000 TL fiyat icin: ${FORM.ankaport}`,
      `Merhaba, AnkaPort Saray ile ilgili kararinizi verdiniz mi? Sorulariniz icin: ${FORM.ankaport} veya ${TEL} - XRE Project`,
    ],
  },
  {
    name: 'İz Royal - Teşvik serisi',
    project: 'IZ Royal',
    stages: ['UC_CVFJAW', 'UC_NCEGFH', 'UC_1UESQL', 'UC_SZGO0N'], // İZ ROYAL, POTANSİYEL, ARANDI, AÇMAYANLAR
    messages: [
      `Merhaba, XRE Project IZ Royal'e ilginiz icin tesekkurler. Incek'te daireler 3.000.000 TL'den. Basvuru: ${FORM.izRoyal}`,
      `Merhaba, IZ Royal: kapali havuz, spor salonu, SPA, kapali otopark, 7/24 guvenlik. Basvuru: ${FORM.izRoyal}`,
      `Merhaba, IZ Royal'de 1+1'den 4+1'e daireler 3.000.000 TL'den basliyor. Size uygun daire icin: ${FORM.izRoyal}`,
      `Merhaba, IZ Royal'i yerinde gormek ister misiniz? Randevu icin: ${FORM.izRoyal} veya ${TEL}`,
      `Merhaba, IZ Royal'i hala degerlendiriyor musunuz? 3.000.000 TL'den baslayan daireler icin: ${FORM.izRoyal}`,
      `Merhaba, IZ Royal ile ilgili kararinizi verdiniz mi? Sorulariniz icin: ${FORM.izRoyal} veya ${TEL}`,
    ],
  },
  {
    name: 'Natura Paryal - Teşvik serisi',
    project: 'Natura Paryal',
    stages: ['UC_BX1JIT'], // NATURA PARYAL
    messages: [
      `Merhaba, XRE Project Natura Paryal'a ilginiz icin tesekkurler. Daireler 3.500.000 TL'den baslayan fiyatlarla. Bilgi icin: ${TEL}`,
      `Merhaba, Natura Paryal projesinin detaylarini ve daire seceneklerini ${SITE} adresinde inceleyebilirsiniz. Sorulariniz icin ${TEL}`,
      `Merhaba, Natura Paryal'da fiyatlar 3.500.000 TL'den basliyor. Size uygun daire ve odeme planini birlikte belirleyelim. ${TEL} - XRE`,
      visit('Natura Paryal'),
      still('Natura Paryal', '3.500.000 TL\'den baslayan daireler'),
      final('Natura Paryal'),
    ],
  },
  {
    name: 'Modaport - Teşvik serisi',
    project: 'Modaport',
    // POTANSİYEL, ARANDI, TEKRAR ARANICAK, ULAŞILAMAYANLAR
    stages: ['UC_1U7HXQ', 'UC_K5VV13', 'UC_JPHTAC', 'UC_T3V4O0'],
    messages: [
      `Merhaba, XRE Project Modaport'a ilginiz icin tesekkurler. 690.000 TL'den baslayan pesinatla daire sahibi olabilirsiniz. Bilgi: ${TEL}`,
      `Merhaba, Modaport'ta daireler 1.890.000 TL, pesinat 690.000 TL'den basliyor. Detaylar: ${SITE} - Sorulariniz icin ${TEL}`,
      `Merhaba, Modaport'ta 690.000 TL pesinatla daire sahibi olun. Size uygun odeme planini birlikte belirleyelim. ${TEL} - XRE Project`,
      visit('Modaport'),
      still('Modaport', '690.000 TL\'den baslayan pesinat secenekleri'),
      final('Modaport'),
    ],
  },
  {
    name: 'EFAS N-Tepe - Teşvik serisi',
    project: 'EFAS N-Tepe',
    stages: ['UC_PQDHUK'], // EFAS İÇİN GELEN
    messages: [
      `Merhaba, XRE Project EFAS N-Tepe'ye ilginiz icin tesekkurler. Pesin fiyatlar: 1+1 3.250.000 TL, 2+1 4.850.000 TL. Bilgi: ${TEL}`,
      `Merhaba, EFAS N-Tepe'de 2+1 bagimsiz daireler 5.950.000 TL pesin fiyatla. Daire seceneklerini birlikte inceleyelim. ${TEL} - XRE`,
      `Merhaba, EFAS N-Tepe pesin fiyatlari: 1+1 3.250.000 TL, 2+1 4.850.000 TL, 2+1 bagimsiz 5.950.000 TL. Bilgi: ${TEL} - XRE`,
      visit('EFAS N-Tepe'),
      still('EFAS N-Tepe', '3.250.000 TL\'den baslayan pesin fiyatlar'),
      final('EFAS N-Tepe'),
    ],
  },
  {
    name: 'Gökdemir Deniz - Teşvik serisi',
    project: 'Gokdemir Deniz',
    stages: ['UC_9E3Z63'], // GÖKDEMİR DENİZ PROJESİ
    messages: [
      `Merhaba, XRE Project Gokdemir Deniz projesine ilginiz icin tesekkurler. Daireler 3.250.000 TL'den baslayan fiyatlarla. Bilgi: ${TEL}`,
      `Merhaba, Gokdemir Deniz fiyatlari: 1+1 3.250.000 TL, 2+1 4.750.000 TL, 3+1 5.950.000 TL. Size uygun daireyi birlikte secelim. ${TEL}`,
      `Merhaba, Gokdemir Deniz projesinin detaylarini ${SITE} adresinde inceleyebilirsiniz. Daire secenekleri ve sorulariniz icin ${TEL}`,
      visit('Gokdemir Deniz'),
      still('Gokdemir Deniz', '3.250.000 TL\'den baslayan daireler'),
      final('Gokdemir Deniz'),
    ],
  },
];

// Artık SMS gitmeyecek projeler.
const RETIRED = [
  'Maximum Life - Teşvik serisi',
  'Gimart - Teşvik serisi',
  'Finest Yasamkent - Teşvik serisi',
  'Didim Akbuk - Teşvik serisi',
  'Eskisehir - Teşvik serisi',
  'Reklamdan Gelen - Genel seri',
];

// Randevu, satış, olumsuz ve kapanış statüleri: müşteri buraya geçince seri durur.
const STOP_STAGES = [
  'UC_WK3LVR', // RANDEVU OLUŞTURANLAR
  'UC_Z3VV8S', // XRE OFİS RANDEVUSU
  'UC_ML92HM', // YAPAY ZEKA RANDEVU OLUŞTURANLAR
  'UC_UB8IU8', // RANDEVUYA KATILIM OLDU
  'UC_W7A1X5', // YAPAY ZEKA RANDEVU SAATİ DÜZENLENECEK
  '8', // TEKLİF GÖNDERİLDİ
  'UC_I8G5YP', // SATIŞ
  'UC_4WD4HQ', // OLUMSUZ
  'UC_QBFMY1', // YAPAY ZEKA OLUMSUZ
  'UC_0JRF4W', // KULLANIM DIŞI NUMARA
  'UC_5THYGJ', // WEST POİNT OLUMSUZ
  'UC_PX5DIZ', // ANKAPORT HİSSE OLUMSUZ
  'UC_ONWDO3', // İZ ROYAL OLUMSUZ
  'UC_BQUY30', // MODAPORT OLUMSUZ
  'UC_PTDA4Y', // ÇANAKKALE BİGA OLUMSUZ
  'UC_9E9WC9', // İMAS TAŞPINAR OLUMSUZ
  'CONVERTED', // Olumlu Müşteri
  'JUNK', // Güven Problemleri
  '5', '1', '2', '3', '4', '9', // Olumsuz / Ertelendi / Fiyat / Lokasyon / Kullanım Dışı / seçim araması
];

const steps = (p) => DAYS.map((day_offset, i) => ({ day_offset, send_time: '10:30', message: p.messages[i] }));

function run(db = openDb(), log = console.log) {
  // Adımları yerinde günceller (aynı gün = aynı kayıt), böylece gönderilmiş mesaj geçmişi korunur.
  const syncSteps = (campaignId, wanted) => {
    const existing = db.prepare('SELECT id, day_offset FROM campaign_steps WHERE campaign_id = ?').all(campaignId);
    const byDay = new Map(existing.map((e) => [e.day_offset, e.id]));
    for (const st of wanted) {
      if (byDay.has(st.day_offset)) {
        db.prepare('UPDATE campaign_steps SET send_time = ?, message = ? WHERE id = ?').run(st.send_time, st.message, byDay.get(st.day_offset));
      } else {
        db.prepare('INSERT INTO campaign_steps (campaign_id, day_offset, send_time, message) VALUES (?, ?, ?, ?)')
          .run(campaignId, st.day_offset, st.send_time, st.message);
      }
    }
    const keep = new Set(wanted.map((st) => st.day_offset));
    for (const e of existing) if (!keep.has(e.day_offset)) db.prepare('DELETE FROM campaign_steps WHERE id = ?').run(e.id);
  };

  db.exec('BEGIN');
  try {
    for (const p of PROJECTS) {
      const existing = db.prepare('SELECT id, active FROM campaigns WHERE name = ?').get(p.name);
      let id;
      if (existing) {
        id = existing.id;
        db.prepare(`UPDATE campaigns SET project = ?, bitrix_entity = 'lead', bitrix_stages = ? WHERE id = ?`)
          .run(p.project, JSON.stringify(p.stages), id);
        log(`Güncellendi (${existing.active ? 'aktif' : 'pasif'}): ${p.name}`);
      } else {
        id = db.prepare(`INSERT INTO campaigns (name, type, project, active, bitrix_entity, bitrix_stages) VALUES (?, 'proje', ?, 0, 'lead', ?)`)
          .run(p.name, p.project, JSON.stringify(p.stages)).lastInsertRowid;
        log(`Oluşturuldu (pasif): ${p.name}`);
      }
      syncSteps(id, steps(p));
    }

    for (const name of RETIRED) {
      const c = db.prepare('SELECT id, active FROM campaigns WHERE name = ?').get(name);
      if (!c) continue;
      const cancelled = db.prepare(`UPDATE enrollments SET status = 'cancelled' WHERE campaign_id = ? AND status = 'active'`).run(c.id).changes;
      if (c.active || cancelled) {
        db.prepare('UPDATE campaigns SET active = 0 WHERE id = ?').run(c.id);
        log(`Kapatıldı: ${name} (${cancelled} devam eden seri durduruldu)`);
      }
    }

    const current = getStopStages(db);
    const missing = STOP_STAGES.filter((s) => !current.includes(s));
    if (missing.length) {
      setStopStages(db, [...current, ...missing]);
      log(`Durdurma statülerine eklendi: ${missing.length}`);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

if (require.main === module) run();
module.exports = { run, steps, PROJECTS, RETIRED, STOP_STAGES, DAYS, FORM };
