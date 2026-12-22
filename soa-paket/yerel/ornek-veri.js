// Bilgisayardaki deneme veritabanı: bir yönetici, iki proje, uydurma müşteriler. Veritabanı doluysa hiçbir şey yapmaz.
'use strict';
const [a, b] = process.versions.node.split('.').map(Number);
if (a < 22 || (a === 22 && b < 13)) { console.error(`Node.js ${process.versions.node} eski. https://nodejs.org adresinden LTS sürümünü kurun.`); process.exit(1); }
if (!process.env.SOA_DB || !process.env.SOA_DB.includes('yerel-veri')) { console.error('Bu dosya yalnız BASLAT ile çalışır.'); process.exit(1); }
const D = require('../v2/db');
if (!D.bir('SELECT id FROM users LIMIT 1')) {
  const simdi = Date.now(), t = g => new Date(simdi - g * 864e5).toISOString();
  const u = { id: D.uuid(), first_name: 'Deneme', last_name: 'Yönetici', role: 'OWNER', email: 'yonetici@example.com', is_active: true, permissions: [] }; D.koy('users', u);
  D.calistir('INSERT INTO sifreler (user_id, pass) VALUES (?,?)', u.id, D.sifreHash('Deneme-12345'));
  const proje = ['Örnek Konakları', 'Deneme Evleri'].map(name => { const p = { id: D.uuid(), name, is_active: true }; D.koy('projects', p); return p; });
  const ad = ['Ayşe Örnek', 'Mehmet Deneme', 'Zeynep Örnek', 'Can Deneme', 'Elif Örnek', 'Murat Deneme', 'Selin Örnek', 'Hakan Deneme'];
  const asama = [['NEW', 'NEW_LEAD'], ['DROPPED_UNREACHABLE', 'UNREACHED'], ['CONTACTED', 'CONTACTED'], ['APPOINTMENT_BOOKED', 'APPOINTMENT_SET'], ['APPOINTMENT_DONE', 'CAME_TO_OFFICE'], ['OFFER_MADE', 'OFFER_MADE']];
  for (let i = 0; i < 24; i++) {
    const [first_name, last_name] = ad[i % ad.length].split(' '), [pipeline_stage, journey_stage] = asama[i % asama.length], z = t(i / 3);
    const contact = { id: D.uuid(), first_name, last_name, gsm_normalized: '+90500000' + String(1000 + i), created_at: z }; D.koy('contacts', contact);
    D.koy('leads', { id: D.uuid(), contact_id: contact.id, contact, pipeline_stage, journey_stage, lifecycle_stage: journey_stage, data_lane: 'NEW', is_active: true, project_id: proje[i % 2].id, created_at: z, updated_at: z, last_event_at: z, current_assignee_user_id: u.id, current_assignee_user: u, sales_assigned_user_id: u.id, sales_user: u });
  }
  console.log('Örnek veriler oluşturuldu.');
}
console.log('Giriş: yonetici@example.com   Şifre: Deneme-12345   (yalnız bu bilgisayardaki deneme için)');
