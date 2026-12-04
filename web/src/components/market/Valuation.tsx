import { Alert, Anchor, Autocomplete, Badge, Button, Group, Modal, NumberInput, Paper, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../../api';
import { toastError } from '../maskedCall';
import { Thumb } from './Thumb';
import { ValuationReports } from './ValuationReports';
import { CATEGORY_LABELS, DEAL_LABELS, money, options, type MarketRow, type Valuation } from './shared';

// Fiyat belirleme: benzer pazar ilanlarından tahmini fiyat aralığı
export function ValuationModal({ opened, onClose, districts }: { opened: boolean; onClose: () => void; districts: string[] }) {
  const [f, setF] = useState({ category: 'konut' as MarketRow['category'], deal: 'satilik', district: '', neighborhood: '', area: '' as number | string, rooms: '' });
  const [result, setResult] = useState<Valuation | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setResult(null); };

  const run = async () => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ category: f.category, deal: f.deal, district: f.district.trim(), neighborhood: f.neighborhood.trim() });
      if (f.area !== '') qs.set('area', String(f.area));
      if (f.category === 'konut' && f.rooms.trim()) qs.set('rooms', f.rooms.trim());
      setResult(await api<Valuation>(`/api/market/valuation?${qs}`));
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const unit = f.deal === 'kiralik' ? ' (aylık kira)' : '';

  return (
    <Modal opened={opened} onClose={onClose} title="Fiyat belirleme" centered radius="lg" size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <Select label="Kategori" allowDeselect={false} value={f.category} data={options(CATEGORY_LABELS)} onChange={(v) => set({ category: v as MarketRow['category'] })} />
          <Select label="Satılık / kiralık" allowDeselect={false} value={f.deal} data={options(DEAL_LABELS)} onChange={(v) => set({ deal: v ?? 'satilik' })} />
          <Autocomplete label="İlçe" required placeholder="Örn. Çankaya" maxLength={80} data={districts} value={f.district} onChange={(v) => set({ district: v })} />
          <TextInput label="Mahalle" placeholder="İsteğe bağlı" maxLength={80} value={f.neighborhood} onChange={(e) => set({ neighborhood: e.currentTarget.value })} />
          <NumberInput label="m²" placeholder="Örn. 120" min={1} max={99999999} allowDecimal={false} thousandSeparator="." decimalSeparator="," value={f.area}
            onChange={(v) => set({ area: v })} />
          {f.category === 'konut' && <TextInput label="Oda sayısı" placeholder="Örn. 3+1" maxLength={12} value={f.rooms} onChange={(e) => set({ rooms: e.currentTarget.value })} />}
        </SimpleGrid>
        <Group justify="flex-end"><Button onClick={run} loading={busy} disabled={!f.district.trim()}>Aralığı hesapla</Button></Group>

        {result && !result.enough && (
          <Alert color="yellow" radius="lg" icon={<IconInfoCircle size={18} />} title="Yeterli veri yok">
            Bu ölçülere uyan {result.count} ilan bulundu; güvenilir bir aralık için en az 5 benzer ilan gerekir. Mahalleyi, m²'yi ya da oda sayısını boş bırakıp yeniden deneyin.
          </Alert>
        )}
        {result?.enough && (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 3 }}>
              {([['Alt', 'low', 'gray'], ['Orta', 'mid', 'xre'], ['Üst', 'high', 'gray']] as const).map(([label, k, color]) => (
                <Paper key={k} p="md" radius="lg" className="card">
                  <Group justify="space-between" gap={4}><Text size="xs" c="dimmed">{label}{unit}</Text>{k === 'mid' && <Badge size="xs" color={color} variant="light">Öneri</Badge>}</Group>
                  {result.price && <Text fw={700} fz="lg">{money(result.price[k])}</Text>}
                  <Text size={result.price ? 'sm' : 'lg'} fw={result.price ? 400 : 700} c={result.price ? 'dimmed' : undefined}>{money(result.per_m2[k])}/m²</Text>
                </Paper>
              ))}
            </SimpleGrid>
            <Text size="sm" c="dimmed">
              {result.count} benzer ilana göre ({result.level === 'mahalle' ? 'mahalle düzeyinde' : 'ilçe düzeyinde'})
              {result.outliers > 0 && `; fiyatı çok farklı ${result.outliers} ilan hesaba katılmadı`}.
              {!result.price && ' Toplam fiyat aralığı için m² yazın.'}
            </Text>
            <Stack gap={6}>
              {result.comps.map((c) => (
                <div key={c.id} className="row-card" style={{ padding: '8px 12px' }}>
                  {result.comps.some((x) => x.thumb_url) && <Thumb url={c.thumb_url} size="tiny" />}
                  <div className="row-main">
                    {c.url
                      ? <Anchor href={c.url} target="_blank" rel="noopener noreferrer" size="sm" fw={600} c="inherit" lineClamp={1}>{c.title}</Anchor>
                      : <Text size="sm" fw={600} lineClamp={1}>{c.title}</Text>}
                    <Text size="xs" c="dimmed">
                      {[`${c.area.toLocaleString('tr-TR')} m²`, money(c.price), `${money(c.per_m2)}/m²`, c.status === 'pasif' ? 'yayından kalktı' : `${c.age_days} gün`].join(' · ')}
                    </Text>
                  </div>
                </div>
              ))}
            </Stack>
            {(result.hidden_comps ?? 0) > 0 && (
              <Text size="xs" c="dimmed">
                {result.comps.length > 0
                  ? `Hesaba giren ${result.hidden_comps} ilan bölgeniz dışında olduğu için burada gösterilmiyor.`
                  : 'Hesaba giren ilanlar bölgeniz dışında olduğu için tek tek gösterilmiyor.'}
              </Text>
            )}
          </Stack>
        )}
        {/* Rapor: hesap yapıldıysa ve en az bir benzer ilan varsa oluşturulabilir; eski raporlar her zaman listelenir */}
        {opened && <ValuationReports params={result && (result.enough || result.count > 0) ? f : null} enough={!!result?.enough} />}
        <Alert color="xre" variant="light" radius="lg" icon={<IconInfoCircle size={18} />}>
          <Text size="sm" fw={600}>Bu bir resmi değerleme değildir; pazar ilanlarına dayalı tahmini aralıktır.</Text>
        </Alert>
      </Stack>
    </Modal>
  );
}
