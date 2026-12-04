import {
  ActionIcon, Badge, Button, Chip, Group, Modal, NumberInput, Pagination, Paper, Select, SimpleGrid, Skeleton, Stack, Text, TextInput, Tooltip,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconCalculator, IconChartBar, IconExternalLink, IconMapPin, IconPlus, IconSearch, IconStar, IconStarFilled } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { toastError, toastOk } from '../components/maskedCall';
import { MarketDrawer } from '../components/market/MarketDrawer';
import {
  CATEGORY_COLORS, CATEGORY_LABELS, DEAL_LABELS, SELLER_LABELS, ageText, money, options, placeText, positionText, regionLabel, sizeText, sourceLabel,
  type MarketRow, type MarketScope, type MarketSummary,
} from '../components/market/shared';
import { Thumb } from '../components/market/Thumb';
import { ValuationModal } from '../components/market/Valuation';
import { Empty } from '../components/Row';
import { formatDate } from '../format';
import { MANAGERS, useSession } from '../session';
import { useLoad } from '../useLoad';
import { ImportBackup } from '../components/market/ImportBackup';

const PAGE = 30;
const SIGNALS: [string, string, keyof MarketSummary['signals'] | null][] = [
  ['', 'Tümü', null], ['yeni', 'Yeni', 'yeni'], ['dusen', 'Fiyatı düşen', 'dusen'], ['artan', 'Fiyatı artan', 'artan'],
  ['yeniden', 'Yeniden yayında', 'yeniden'], ['yorgun', 'Uzun süredir yayında', 'yorgun'], ['ort-alti', 'Ortalamanın altında', 'ort_alti'], ['takip', 'Takibim', 'takip'],
];
const SORTS = [
  { value: 'recent', label: 'En yeni' }, { value: 'price', label: 'Fiyatı düşük' }, { value: 'per_m2', label: 'm² fiyatı düşük' },
  { value: 'age', label: 'En uzun süredir yayında' }, { value: 'drop', label: 'En çok fiyat düşen' },
];
const EMPTY_DRAFT = { title: '', category: 'konut', deal: 'satilik', seller_type: 'bilinmiyor', city: '', district: '', neighborhood: '', rooms: '', area: '' as number | string, price: '' as number | string, url: '' };

// Pazar: ofis dışındaki ilanların piyasa görünümü (veri İlan5 tarayıcı eklentisinden gelir)
export function Market() {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const [f, setF] = useState({ category: '', deal: '', district: '', seller: '', source: '', status: 'aktif', sort: 'recent', signal: '' });
  const [q, setQ] = useState('');
  const [query] = useDebouncedValue(q.trim(), 250);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [valuing, setValuing] = useState(false);
  const [draft, setDraft] = useState<typeof EMPTY_DRAFT | null>(null);
  const [saving, setSaving] = useState(false);
  // "Takibim" seçilince yayından kalkanlar da görünsün diye durum "Hepsi" olur; başka işarete geçince "Yayında"ya döner
  const set = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPage(1); };
  useEffect(() => { setPage(1); }, [query]);

  const summary = useLoad(() => api<MarketSummary>(`/api/market/summary?${new URLSearchParams({ category: f.category, deal: f.deal })}`), [f.category, f.deal]);
  const list = useLoad(() => api<{ total: number; rows: MarketRow[] } & MarketScope>(
    `/api/market?${new URLSearchParams({ ...f, q: query, limit: String(PAGE), offset: String((page - 1) * PAGE) })}`), [f, query, page]);
  const reload = () => { list.reload(); summary.reload(); };
  const s = summary.data;
  // Danışman yalnızca uzmanlık bölgesindeki ilanları görür; bölgesi yoksa liste yerine uyarı çıkar
  const noRegion = !!s?.no_region;
  const noData = !!s && !noRegion && !s.last_ingest_at;
  const myRegions = s?.restricted ? s.regions : [];

  const toggleFavorite = async (l: MarketRow) => {
    try {
      await api(`/api/market/${l.id}/follow`, { method: 'PUT', body: { favorite: !l.follow?.favorite } });
      reload();
    } catch (e) { toastError(e); }
  };
  const add = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await api('/api/market', { method: 'POST', body: { ...draft, area: draft.area === '' ? null : draft.area, price: draft.price === '' ? null : draft.price } });
      toastOk('Pazar ilanı eklendi');
      setDraft(null);
      reload();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };

  const stats: [string, string][] = s ? [
    ['Aktif ilan', s.total_active.toLocaleString('tr-TR')], ['Son 7 günde yeni', s.new_7d.toLocaleString('tr-TR')],
    ['Son 7 günde kalkan', s.removed_7d.toLocaleString('tr-TR')], ['Son veri', s.last_ingest_at ? formatDate(s.last_ingest_at) : 'Henüz yok'],
  ] : [];
  const actions = (
    <Group gap="xs">
      <Button variant="light" leftSection={<IconCalculator size={16} />} onClick={() => setValuing(true)}>Fiyat belirleme</Button>
      {isManager && <Button variant="default" leftSection={<IconPlus size={16} />} onClick={() => setDraft(EMPTY_DRAFT)}>İlan ekle</Button>}
      {isManager && <ImportBackup onDone={reload} />}
    </Group>
  );

  return (
    <Stack gap="md">
      {summary.loading && !s && <Skeleton h={80} radius={16} />}
      {summary.error && !s && <Text c="red.4">{summary.error}</Text>}

      {noRegion && (
        <Empty icon={IconMapPin} title="Size henüz bir uzmanlık bölgesi atanmadı.">
          <Text size="sm" c="dimmed" maw={520}>Yöneticinizden bölge atamasını isteyin. Bölgeniz atanınca o bölgenin pazar ilanları burada görünür.</Text>
        </Empty>
      )}

      {noData && (
        <Empty icon={IconChartBar} title="Henüz pazar verisi yok.">
          <Text size="sm" c="dimmed" maw={520}>
            Pazar ilanları ofisin İlan5 tarayıcı eklentisindeki arşivden gelir. İlan5 panelinde Ayarlar ve yedek bölümünden JSON yedeğini indirin,
            sonra buradan yükleyin. Yalnızca ilan bilgisi yüklenir; satıcıların adı ve telefonu alınmaz.
          </Text>
          {isManager && <ImportBackup onDone={reload} />}
          {isManager
            ? <><Text size="sm" c="dimmed">İsterseniz ilanları elle de ekleyebilirsiniz.</Text><Button leftSection={<IconPlus size={16} />} onClick={() => setDraft(EMPTY_DRAFT)}>İlan ekle</Button></>
            : <Text size="sm" c="dimmed">Yöneticiniz ilanları elle de ekleyebilir.</Text>}
        </Empty>
      )}

      {s && !noData && !noRegion && (
        <>
          {myRegions.length > 0 && (
            <Group gap={6} wrap="nowrap" align="flex-start">
              <IconMapPin size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--mantine-color-dimmed)' }} />
              <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                Bölgeniz: <Text span c="var(--mantine-color-text)" fw={600}>{myRegions.map(regionLabel).join(', ')}</Text>
              </Text>
            </Group>
          )}
          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
            {stats.map(([k, v]) => (
              <Paper key={k} p="md" radius="lg" className="card"><Text size="xs" c="dimmed">{k}</Text><Text fw={700} fz={k === 'Son veri' ? 'md' : 'xl'}>{v}</Text></Paper>
            ))}
          </SimpleGrid>
          {!s.ingest_enabled && <Text size="xs" c="dimmed">Eklentiden veri aktarımı kapalı (sunucuda INGEST_TOKEN tanımlı değil); yalnızca elle eklenen ilanlar görünür.</Text>}

          <Group justify="space-between" gap="xs">
            <Chip.Group value={f.signal} onChange={(v) => set({ signal: v as string, status: v === 'takip' ? 'hepsi' : f.signal === 'takip' ? 'aktif' : f.status })}>
              <Group gap={6}>
                {SIGNALS.map(([value, label, key]) => (
                  <Chip key={value} value={value} size="xs" radius="xl" variant="light">{label}{key ? ` · ${s.signals[key]}` : ''}</Chip>
                ))}
              </Group>
            </Chip.Group>
            {actions}
          </Group>

          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
            <Select aria-label="Kategori" placeholder="Kategori" clearable value={f.category || null} data={options(CATEGORY_LABELS)} onChange={(v) => set({ category: v ?? '' })} />
            <Select aria-label="Satılık ya da kiralık" placeholder="Satılık / kiralık" clearable value={f.deal || null} data={options(DEAL_LABELS)} onChange={(v) => set({ deal: v ?? '' })} />
            <Select aria-label="İlçe" placeholder="İlçe" clearable searchable value={f.district || null} onChange={(v) => set({ district: v ?? '' })}
              data={[...new Set([...s.districts.map((d) => d.district), ...(f.district ? [f.district] : [])])]} />
            <Select aria-label="Kaynak" placeholder="Kaynak" clearable value={f.source || null} data={s.sources.map((v) => ({ value: v, label: sourceLabel(v) }))}
              onChange={(v) => set({ source: v ?? '' })} />
            <Select aria-label="Kimden" placeholder="Kimden" clearable value={f.seller || null} data={options(SELLER_LABELS)} onChange={(v) => set({ seller: v ?? '' })} />
            <Select aria-label="Durum" allowDeselect={false} value={f.status} onChange={(v) => set({ status: v ?? 'aktif' })}
              data={[{ value: 'aktif', label: 'Yayında' }, { value: 'pasif', label: 'Yayından kalkan' }, { value: 'hepsi', label: 'Hepsi' }]} />
            <Select aria-label="Sıralama" allowDeselect={false} value={f.sort} data={SORTS} onChange={(v) => set({ sort: v ?? 'recent' })} />
            <TextInput aria-label="Ara" value={q} onChange={(e) => setQ(e.currentTarget.value)} maxLength={100} leftSection={<IconSearch size={16} />} placeholder="Başlık, semt, ilan no" />
          </SimpleGrid>

          <Stack gap="xs">
            {list.loading && !list.data && [1, 2, 3].map((i) => <Skeleton key={i} h={96} radius={16} />)}
            {list.error && <Text c="red.4">{list.error}</Text>}
            {list.data && !list.data.rows.length && <Empty icon={IconChartBar} title="Bu seçimlere uyan pazar ilanı yok." />}
            {list.data?.rows.map((l) => <MarketCard key={l.id} l={l} onOpen={() => setOpenId(l.id)} onFavorite={() => toggleFavorite(l)} />)}
          </Stack>
          {list.data && list.data.total > PAGE && (
            <Group justify="center"><Pagination total={Math.ceil(list.data.total / PAGE)} value={page} onChange={setPage} size="sm" radius="xl" siblings={0} /></Group>
          )}
        </>
      )}

      <MarketDrawer id={openId} canDelete={me?.role === 'admin'} onClose={() => setOpenId(null)} onOpen={setOpenId} onChanged={reload} />
      <ValuationModal opened={valuing} onClose={() => setValuing(false)} districts={(s?.districts ?? []).map((d) => d.district)} />

      <Modal opened={!!draft} onClose={() => setDraft(null)} title="Pazar ilanı ekle" centered radius="lg">
        {draft && (
          <Stack>
            <TextInput label="Başlık" required maxLength={300} placeholder="Çankaya 3+1 daire" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.currentTarget.value })} />
            <SimpleGrid cols={{ base: 1, xs: 2 }}>
              <Select label="Kategori" allowDeselect={false} value={draft.category} data={options(CATEGORY_LABELS)} onChange={(v) => setDraft({ ...draft, category: v ?? 'konut' })} />
              <Select label="Satılık / kiralık" allowDeselect={false} value={draft.deal} data={options(DEAL_LABELS)} onChange={(v) => setDraft({ ...draft, deal: v ?? 'satilik' })} />
              <TextInput label="İl" maxLength={80} value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.currentTarget.value })} />
              <TextInput label="İlçe" maxLength={80} value={draft.district} onChange={(e) => setDraft({ ...draft, district: e.currentTarget.value })} />
              <TextInput label="Mahalle" maxLength={80} value={draft.neighborhood} onChange={(e) => setDraft({ ...draft, neighborhood: e.currentTarget.value })} />
              <TextInput label="Oda sayısı" placeholder="3+1" maxLength={12} value={draft.rooms} onChange={(e) => setDraft({ ...draft, rooms: e.currentTarget.value })} />
              <NumberInput label="m²" min={1} allowDecimal={false} thousandSeparator="." decimalSeparator="," value={draft.area} onChange={(v) => setDraft({ ...draft, area: v })} />
              <NumberInput label="Fiyat" min={1} allowDecimal={false} thousandSeparator="." decimalSeparator="," suffix=" ₺" value={draft.price} onChange={(v) => setDraft({ ...draft, price: v })} />
            </SimpleGrid>
            <Select label="Kimden" allowDeselect={false} value={draft.seller_type} data={options(SELLER_LABELS)} onChange={(v) => setDraft({ ...draft, seller_type: v ?? 'bilinmiyor' })} />
            <TextInput label="İlan bağlantısı" placeholder="https://" maxLength={500} value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.currentTarget.value })} />
            <Text size="xs" c="dimmed">Satıcının adı ve telefonu buraya yazılmaz; yalnızca ilanın piyasa bilgisi tutulur.</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setDraft(null)}>Vazgeç</Button>
              <Button onClick={add} loading={saving} disabled={!draft.title.trim()}>Kaydet</Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}

// Liste kartı: tıklayınca ayrıntı açılır; yıldız favoriye ekler, ok simgesi ilanı yeni sekmede açar
function MarketCard({ l, onOpen, onFavorite }: { l: MarketRow; onOpen: () => void; onFavorite: () => void }) {
  const pos = positionText(l.pos_pct);
  const delta = l.price_delta_pct;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <div className="row-card" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}
      style={{ alignItems: 'flex-start', cursor: 'pointer', opacity: l.status === 'pasif' ? 0.6 : 1 }}>
      <Thumb url={l.thumb_url} />
      <div className="row-main">
        <Text fw={600} lineClamp={2} style={{ overflowWrap: 'anywhere' }}>{l.title}</Text>
        <Text size="sm" c="dimmed" lineClamp={1}>{[placeText(l), sizeText(l)].filter(Boolean).join(' · ') || 'Yer bilgisi yok'}</Text>
        <Group gap={8} mt={4} align="baseline">
          <Text fw={700}>{money(l.price, l.currency) || 'Fiyat yok'}</Text>
          {l.per_m2 && <Text size="sm" c="dimmed">{money(l.per_m2, l.currency)}/m²</Text>}
          {!!delta && <Text size="sm" fw={600} c={delta < 0 ? 'lime.4' : 'red.4'}>{delta < 0 ? '↓' : '↑'} %{Math.abs(delta).toLocaleString('tr-TR')}</Text>}
        </Group>
        <Group gap={6} mt={6}>
          <Badge size="sm" variant="light" color={CATEGORY_COLORS[l.category]}>{CATEGORY_LABELS[l.category]}</Badge>
          {l.deal === 'kiralik' && <Badge size="sm" variant="light" color="gray">Kiralık</Badge>}
          <Badge size="sm" variant="outline" color="gray">{sourceLabel(l.source)}</Badge>
          {l.seller_type !== 'bilinmiyor' && <Badge size="sm" variant="light" color="xre">{SELLER_LABELS[l.seller_type]}</Badge>}
          {l.status === 'pasif' ? <Badge size="sm" variant="light" color="red">Yayından kalktı</Badge> : <Badge size="sm" variant="light" color="gray">{ageText(l.age_days)}</Badge>}
          {l.relisted_count > 0 && <Badge size="sm" variant="light" color="yellow">Yeniden yayında</Badge>}
          {pos && <Badge size="sm" variant="light" color={pos.color}>{pos.label}</Badge>}
        </Group>
      </div>
      <Stack gap={4} onClick={stop} onKeyDown={stop}>
        <Tooltip label={l.follow?.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}>
          <ActionIcon variant="subtle" color={l.follow?.favorite ? 'yellow' : 'gray'} onClick={onFavorite} aria-label={l.follow?.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'} aria-pressed={!!l.follow?.favorite}>
            {l.follow?.favorite ? <IconStarFilled size={18} /> : <IconStar size={18} />}
          </ActionIcon>
        </Tooltip>
        {l.url && (
          <Tooltip label="İlanı yeni sekmede aç">
            <ActionIcon component="a" href={l.url} target="_blank" rel="noopener noreferrer" variant="subtle" color="gray" aria-label="İlanı yeni sekmede aç"><IconExternalLink size={18} /></ActionIcon>
          </Tooltip>
        )}
      </Stack>
    </div>
  );
}
