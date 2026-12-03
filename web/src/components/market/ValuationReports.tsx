import { ActionIcon, Alert, Badge, Button, Collapse, Group, NumberInput, Paper, SimpleGrid, Skeleton, Stack, Text, TextInput, Textarea, Tooltip } from '@mantine/core';
import { IconBrandWhatsapp, IconCopy, IconExternalLink, IconEye, IconFileText, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../../api';
import { formatDate } from '../../format';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { money } from './shared';

// Sunucudan gelen rapor özeti (müşteriye verilen sayfa: /r/<token>)
export type ValuationReport = {
  id: number; token: string; path: string; url: string; title: string; client_name: string | null; note: string | null;
  asking_price: number | null; deal: 'satilik' | 'kiralik'; enough: boolean; count: number;
  per_m2: { low: number; mid: number; high: number } | null; price: { low: number; mid: number; high: number } | null;
  views: number; last_view_at: string | null; created_at: string; user_id: number | null; user_name: string | null;
};
// Hesapta kullanılan ölçüler (rapor aynı ölçülerle sunucuda yeniden hesaplanıp saklanır)
export type ValuationParams = { category: string; deal: string; district: string; neighborhood: string; area: number | string; rooms: string };

const API = '/api/reports/valuation';
// Rapor sayfası panel ile aynı alan adında yayınlanır
const publicUrl = (path: string) => `${window.location.origin}${path}`;
const whatsAppShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
async function copyLink(path: string, okText = 'Bağlantı kopyalandı') {
  try {
    await navigator.clipboard.writeText(publicUrl(path));
    toastOk(okText);
  } catch {
    toastError(new Error('Bağlantı kopyalanamadı. Raporu açıp adres çubuğundan kopyalayabilirsiniz.'));
  }
}
const shareText = (r: ValuationReport) => `${r.title} için hazırladığım fiyat belirleme raporu: ${publicUrl(r.path)}`;

function LinkActions({ report }: { report: ValuationReport }) {
  return (
    <Group gap="xs" wrap="wrap">
      <Button component="a" href={report.path} target="_blank" rel="noopener noreferrer" size="xs" variant="light" leftSection={<IconExternalLink size={14} />}>Aç</Button>
      <Button size="xs" variant="light" color="gray" leftSection={<IconCopy size={14} />} onClick={() => copyLink(report.path)}>Kopyala</Button>
      <Button component="a" href={whatsAppShare(shareText(report))} target="_blank" rel="noopener noreferrer" size="xs" variant="light" color="green"
        leftSection={<IconBrandWhatsapp size={14} />}>WhatsApp'ta paylaş</Button>
    </Group>
  );
}

// Fiyat belirleme sonucunun altında: "Rapor oluştur" formu ve "Raporlarım" listesi.
// params verilmişse (hesap yapılmış ve en az bir benzer ilan bulunmuşsa) rapor oluşturulabilir.
export function ValuationReports({ params, enough }: { params: ValuationParams | null; enough: boolean }) {
  const { data, error, loading, setData, reload } = useLoad(() => api<ValuationReport[]>(API), []);
  const [formOpen, setFormOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [form, setForm] = useState({ client_name: '', subject_title: '', note: '', asking_price: '' as number | string });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ValuationReport | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const reports = data ?? [];
  const kiralik = params?.deal === 'kiralik';
  // m² girilmeden toplam tutar m² fiyatlarıyla karşılaştırılamaz
  const hasArea = !!params && params.area !== '' && Number(params.area) > 0;

  const create = async () => {
    if (!params) return;
    setCreating(true);
    try {
      const report = await api<ValuationReport>(API, {
        method: 'POST',
        body: {
          category: params.category, deal: params.deal, district: params.district.trim(), neighborhood: params.neighborhood.trim() || undefined,
          area: params.area === '' ? undefined : Number(params.area),
          rooms: params.category === 'konut' && params.rooms.trim() ? params.rooms.trim() : undefined,
          client_name: form.client_name.trim() || undefined, subject_title: form.subject_title.trim() || undefined, note: form.note.trim() || undefined,
          asking_price: form.asking_price === '' ? undefined : Number(form.asking_price),
        },
      });
      // Liste daha önce yüklenebildiyse yeni rapor hemen başa eklenir. Yüklenemediyse (ya da hâlâ yükleniyorsa) tek raporluk
      // eksik bir liste gösterilmez; her durumda liste sunucudan yeniden alınır (yolda olan eski cevap da böylece yok sayılır).
      if (data) setData([report, ...data.filter((x) => x.id !== report.id)]);
      reload();
      setCreated(report);
      setFormOpen(false);
      setForm({ client_name: '', subject_title: '', note: '', asking_price: '' });
      toastOk('Rapor hazır');
    } catch (e) {
      toastError(e);
    } finally {
      setCreating(false);
    }
  };

  const remove = async (r: ValuationReport) => {
    if (!window.confirm('Bu rapor silinsin mi? Gönderdiğiniz kişiler raporu artık açamaz.')) return;
    setBusyId(r.id);
    try {
      await api(`${API}/${r.id}`, { method: 'DELETE' });
      setData(reports.filter((x) => x.id !== r.id));
      if (created?.id === r.id) setCreated(null);
      toastOk('Rapor silindi');
    } catch (e) {
      toastError(e);
      reload();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack gap="sm">
      {params && created && !formOpen && (
        <Alert color="lime" variant="light" radius="lg" title="Rapor hazır">
          <Stack gap="xs">
            <Text size="sm">Müşterinize bağlantıyı gönderebilirsiniz. Açılan sayfa yazdırılabilir ve PDF olarak kaydedilebilir.</Text>
            <Text size="sm" fw={600} style={{ wordBreak: 'break-all' }}>{publicUrl(created.path)}</Text>
            <LinkActions report={created} />
          </Stack>
        </Alert>
      )}

      <Group justify="space-between" gap="xs">
        <Button variant="subtle" color="gray" size="sm" onClick={() => setListOpen(!listOpen)} aria-expanded={listOpen}>
          Raporlarım{data ? ` (${reports.length})` : error ? ' (yüklenemedi)' : ''}
        </Button>
        {params && !formOpen && (
          <Button leftSection={<IconFileText size={16} />} variant={created ? 'light' : 'filled'} onClick={() => { setFormOpen(true); setCreated(null); }}>
            Rapor oluştur
          </Button>
        )}
      </Group>

      <Collapse expanded={!!params && formOpen}>
        <Paper p="md" radius="lg" className="card">
          <Stack gap="sm">
            <Text fw={600}>Rapor oluştur</Text>
            {!enough && (
              <Alert color="yellow" variant="light" radius="md">
                Benzer ilan sayısı az olduğu için rapor bir fiyat aralığı önermez; yalnızca bulunan ilanları ve bu uyarıyı gösterir.
              </Alert>
            )}
            <SimpleGrid cols={{ base: 1, xs: 2 }}>
              <TextInput label="Müşteri adı" placeholder="İsteğe bağlı" description="Yazarsanız raporda görünür" maxLength={80} value={form.client_name}
                onChange={(e) => setForm({ ...form, client_name: e.currentTarget.value })} />
              <TextInput label="Başlık" placeholder="Örn. Çayyolu 3+1 daire" description="Boş bırakırsanız ölçülerden yazılır" maxLength={120} value={form.subject_title}
                onChange={(e) => setForm({ ...form, subject_title: e.currentTarget.value })} />
            </SimpleGrid>
            <NumberInput label={kiralik ? 'İstenen kira (₺)' : 'İstenen fiyat (₺)'} placeholder="İsteğe bağlı" description={hasArea ? 'Mal sahibinin düşündüğü tutar; raporda aralıkla karşılaştırılır'
                : 'Raporda yalnızca yazılır. Aralıkla karşılaştırılması için yukarıda m² yazıp yeniden hesaplayın.'}
              min={1} max={999999999999} allowDecimal={false} thousandSeparator="." decimalSeparator="," value={form.asking_price}
              onChange={(v) => setForm({ ...form, asking_price: v })} />
            <Textarea label="Not" placeholder="Raporda “Danışmanınızın görüşü” başlığıyla görünür (isteğe bağlı)" autosize minRows={2} maxRows={6} maxLength={1000}
              value={form.note} onChange={(e) => setForm({ ...form, note: e.currentTarget.value })} />
            <Group justify="flex-end" gap="xs">
              <Button variant="subtle" color="gray" onClick={() => setFormOpen(false)}>Vazgeç</Button>
              <Button onClick={create} loading={creating}>Raporu hazırla</Button>
            </Group>
          </Stack>
        </Paper>
      </Collapse>

      <Collapse expanded={listOpen}>
        <Stack gap={6}>
          {error && !data && (
            <Alert color="red" variant="light" radius="md">
              <Group justify="space-between" gap="xs">
                <Text size="sm">Raporlarınız yüklenemedi: {error}</Text>
                <Button size="xs" variant="light" color="red" onClick={reload} loading={loading}>Yeniden dene</Button>
              </Group>
            </Alert>
          )}
          {loading && !data && <Skeleton height={56} radius="lg" />}
          {data && reports.length === 0 && <Text size="sm" c="dimmed">Henüz rapor yok. Bir aralık hesaplayıp “Rapor oluştur”a basın.</Text>}
          {reports.map((r) => (
            <div key={r.id} className="row-card" style={{ padding: '8px 12px' }}>
              <div className="row-main">
                <Group gap={6} wrap="nowrap">
                  <Text size="sm" fw={600} lineClamp={1}>{r.title}</Text>
                  {!r.enough && <Badge size="xs" color="yellow" variant="light" style={{ flexShrink: 0 }}>Az veri</Badge>}
                </Group>
                <Text size="xs" c="dimmed">
                  {[r.client_name, r.price ? `${money(r.price.low)} – ${money(r.price.high)}` : r.per_m2 ? `${money(r.per_m2.low)} – ${money(r.per_m2.high)}/m²` : null,
                    formatDate(r.created_at), r.user_name].filter(Boolean).join(' · ')}
                </Text>
              </div>
              <Group gap={4} wrap="nowrap">
                <Tooltip label={r.views ? `${r.views} kez açıldı` : 'Henüz açılmadı'}>
                  <Group gap={2} wrap="nowrap" c="dimmed"><IconEye size={14} /><Text size="xs">{r.views}</Text></Group>
                </Tooltip>
                <Tooltip label="Aç">
                  <ActionIcon component="a" href={r.path} target="_blank" rel="noopener noreferrer" variant="subtle" color="gray" aria-label={`${r.title} raporunu aç`}>
                    <IconExternalLink size={16} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label="Bağlantıyı kopyala">
                  <ActionIcon variant="subtle" color="gray" aria-label={`${r.title} raporunun bağlantısını kopyala`} onClick={() => copyLink(r.path)}><IconCopy size={16} /></ActionIcon>
                </Tooltip>
                <Tooltip label="WhatsApp'ta paylaş">
                  <ActionIcon component="a" href={whatsAppShare(shareText(r))} target="_blank" rel="noopener noreferrer" variant="subtle" color="green"
                    aria-label={`${r.title} raporunu WhatsApp'ta paylaş`}><IconBrandWhatsapp size={16} /></ActionIcon>
                </Tooltip>
                <Tooltip label="Sil">
                  <ActionIcon variant="subtle" color="red" aria-label={`${r.title} raporunu sil`} loading={busyId === r.id} onClick={() => remove(r)}><IconTrash size={16} /></ActionIcon>
                </Tooltip>
              </Group>
            </div>
          ))}
        </Stack>
      </Collapse>
    </Stack>
  );
}
