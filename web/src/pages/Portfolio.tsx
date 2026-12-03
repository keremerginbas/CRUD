import { ImportExport } from '../components/portfolio/ImportExport';
import { ShareButton } from '../components/share/ShareButton';
import { ActionIcon, Badge, Button, Group, Modal, Paper, Progress, RingProgress, SegmentedControl, Select, SimpleGrid, Skeleton, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconBuildingStore, IconExternalLink, IconHistory, IconPencil, IconPhone, IconPlayerPlay, IconSearch, IconSquareX } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../api';
import { Fab } from '../components/Fab';
import { formatPrice } from '../components/ListingPicker';
import { toastError, toastOk } from '../components/maskedCall';
import { ListingForm, type ListingDraft } from '../components/portfolio/ListingForm';
import { ListingHistory } from '../components/portfolio/ListingHistory';
import { Cover } from '../components/portfolio/ListingPhotos';
import { CLOSE_REASONS, DEAL_LABELS, closeReasonLabel, compactPrice, healthColor, pctText, type PortfolioRow, type PortfolioSummary } from '../components/portfolio/shared';
import { Empty } from '../components/Row';
import { MANAGERS, useSession } from '../session';
import { SPECIALTY_COLORS, SPECIALTY_LABELS } from '../specialties';
import { useLoad } from '../useLoad';

const AGING_COLORS = ['lime.5', 'teal.5', 'yellow.5', 'orange.5', 'red.5'];
const SORTS = [
  { value: 'health', label: 'Önce dikkat isteyenler' }, { value: 'age', label: 'En uzun süredir yayında' },
  { value: 'recent', label: 'En yeni' }, { value: 'price', label: 'En yüksek fiyat' },
];
const STATUSES = [{ value: 'aktif', label: 'Yayında' }, { value: 'kapali', label: 'Kapananlar' }, { value: 'hepsi', label: 'Hepsi' }];

export function Portfolio() {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const [scope, setScope] = useState<'mine' | 'all'>(isManager ? 'all' : 'mine');
  const [status, setStatus] = useState('aktif');
  const [category, setCategory] = useState('');
  const [deal, setDeal] = useState('');
  const [sort, setSort] = useState('health');
  const [q, setQ] = useState('');
  const [query] = useDebouncedValue(q.trim(), 250);
  const { data, error, loading, reload } = useLoad(
    () => api<{ rows: PortfolioRow[]; summary: PortfolioSummary }>(
      `/api/portfolio?scope=${scope}&status=${status}&category=${category}&deal=${deal}&sort=${sort}&q=${encodeURIComponent(query)}`),
    [scope, status, category, deal, sort, query],
  );
  const [draft, setDraft] = useState<ListingDraft | null>(null);
  const [history, setHistory] = useState<PortfolioRow | null>(null);
  const [closing, setClosing] = useState<PortfolioRow | null>(null);
  const [reason, setReason] = useState('satildi');
  const [busy, setBusy] = useState(false);

  const s = data?.summary;
  const agingTotal = s?.aging.reduce((t, a) => t + a.count, 0) ?? 0;
  const canEdit = (l: PortfolioRow) => isManager || l.user_id === me?.id;
  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    try { await api(path, { method: 'POST', body }); toastOk(done); setClosing(null); reload(); }
    catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const askClose = (l: PortfolioRow) => { setReason(l.deal === 'kiralik' ? 'kiralandi' : 'satildi'); setClosing(l); };

  return (
    <Stack gap="lg">
      <ImportExport onDone={reload} />
      <SimpleGrid cols={{ base: 2, xs: 3, md: 5 }}>
        {([
          ['Yayındaki ilan', s ? s.active : '–', s?.closed ? `${s.closed} kapanan` : null, undefined],
          ['Ort. yayın süresi', s?.avg_age != null ? `${s.avg_age} gün` : '—', null, undefined],
          ['Ort. sağlık', s?.avg_health != null ? s.avg_health : '—', '100 üzerinden', s?.avg_health != null ? `${healthColor(s.avg_health)}.4` : undefined],
          ['Dikkat isteyen', s ? s.flagged : '–', 'sağlığı 60 altı', s?.flagged ? 'red.4' : undefined],
          ['Satılık toplam değer', s ? compactPrice(s.total_value) : '–', null, undefined],
        ] as const).map(([k, v, hint, color]) => (
          <Paper key={k} p="md" radius="lg" className="card">
            <Text size="xs" c="dimmed">{k}</Text>
            <Text fw={700} size="xl" c={color}>{v}</Text>
            {hint && <Text size="xs" c="dimmed">{hint}</Text>}
          </Paper>
        ))}
      </SimpleGrid>

      {s && agingTotal > 0 && (
        <Paper p="md" radius="lg" className="card">
          <Group justify="space-between" mb="sm" gap="xs">
            <Text fw={600}>Yayın süresi dağılımı</Text>
            <Group gap={6}>
              {s.by_category.filter((c) => c.satilik + c.kiralik > 0).map((c) => (
                <Badge key={c.category} size="sm" variant="light" color={SPECIALTY_COLORS[c.category]}>
                  {SPECIALTY_LABELS[c.category]}: {c.satilik} satılık · {c.kiralik} kiralık
                </Badge>
              ))}
            </Group>
          </Group>
          <Progress.Root size={18} radius="xl" aria-label="Yayın süresi dağılımı">
            {s.aging.map((a, i) => a.count > 0 && (
              <Tooltip key={a.label} label={`${a.label} gün: ${a.count} ilan`}>
                <Progress.Section value={(a.count / agingTotal) * 100} color={AGING_COLORS[i]} />
              </Tooltip>
            ))}
          </Progress.Root>
          <Group gap="md" mt="sm">
            {s.aging.map((a, i) => (
              <Group key={a.label} gap={6} wrap="nowrap">
                <span style={{ width: 10, height: 10, borderRadius: 3, background: `var(--mantine-color-${AGING_COLORS[i].replace('.', '-')})` }} />
                <Text size="xs" c="dimmed">{a.label} gün <Text span fw={600} c="gray.3">{a.count}</Text></Text>
              </Group>
            ))}
          </Group>
        </Paper>
      )}

      <Stack gap="sm">
        <Group gap="sm">
          <SegmentedControl value={scope} onChange={(v) => setScope(v as 'mine' | 'all')} radius="xl" size="xs"
            data={[{ value: 'mine', label: 'Benim' }, { value: 'all', label: 'Tüm ofis' }]} />
          <SegmentedControl value={deal} onChange={setDeal} radius="xl" size="xs"
            data={[{ value: '', label: 'Hepsi' }, { value: 'satilik', label: 'Satılık' }, { value: 'kiralik', label: 'Kiralık' }]} />
        </Group>
        <TextInput value={q} onChange={(e) => setQ(e.currentTarget.value)} maxLength={80} leftSection={<IconSearch size={16} />}
          placeholder="İlan no, başlık, semt, mahalle ya da danışman" aria-label="İlan ara" />
        <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm">
          <Select aria-label="Kategori" allowDeselect={false} value={category} onChange={(v) => setCategory(v ?? '')}
            data={[{ value: '', label: 'Tüm kategoriler' }, ...Object.entries(SPECIALTY_LABELS).map(([value, label]) => ({ value, label }))]} />
          <Select aria-label="Durum" allowDeselect={false} value={status} onChange={(v) => setStatus(v ?? 'aktif')} data={STATUSES} />
          <Select aria-label="Sıralama" allowDeselect={false} value={sort} onChange={(v) => setSort(v ?? 'health')} data={SORTS} />
        </SimpleGrid>
      </Stack>

      <Stack gap="sm" style={{ opacity: loading && data ? 0.6 : 1 }}>
        {loading && !data && [1, 2, 3].map((i) => <Skeleton key={i} h={150} radius="lg" />)}
        {error && <Text c="red.5" ta="center" py="xl">{error}</Text>}
        {data && !data.rows.length && (
          <Empty icon={IconBuildingStore} title={scope === 'mine' && status === 'aktif' && !query && !category && !deal ? 'Yayında ilanınız yok.' : 'Bu filtrede ilan yok.'}>
            <Button variant="light" onClick={() => setDraft({})}>İlan ekle</Button>
          </Empty>
        )}
        {data?.rows.map((l) => (
          <Paper key={l.id} p="md" radius="lg" className="card" style={{ opacity: l.active ? 1 : 0.7 }}>
            <Group wrap="nowrap" align="flex-start" gap="sm">
              <Cover url={l.cover_url} count={l.photo_count} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Group gap={6} mb={4}>
                  <Badge size="sm" variant="light" color={SPECIALTY_COLORS[l.category]}>{SPECIALTY_LABELS[l.category]}</Badge>
                  <Badge size="sm" variant="light" color={l.deal === 'kiralik' ? 'orange' : 'xre'}>{DEAL_LABELS[l.deal]}</Badge>
                  {l.health == null && <Badge size="sm" color="gray" variant="outline">{closeReasonLabel(l.close_reason)}</Badge>}
                  <Text size="xs" c="dimmed">{l.ref}</Text>
                </Group>
                <Text fw={600} lineClamp={2} style={{ overflowWrap: 'anywhere' }}>{l.title}</Text>
                <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                  {[[l.district, l.neighborhood].filter(Boolean).join(' / '), l.rooms, l.area ? `${l.area.toLocaleString('tr-TR')} m²` : null].filter(Boolean).join(' · ') || 'Konum ve ölçü girilmemiş'}
                </Text>
              </div>
              {/* Kapalı ilanda sağlık puanı olmaz; kapanış nedeni yukarıdaki etiketlerde yazar */}
              {l.health != null ? (
                <Tooltip label={`Sağlık puanı: ${l.health} / 100`}>
                  <RingProgress size={52} thickness={5} roundCaps style={{ flex: 'none' }} sections={[{ value: l.health, color: `${healthColor(l.health)}.5` }]}
                    label={<Text ta="center" size="sm" fw={700} c={`${healthColor(l.health)}.4`}>{l.health}</Text>} />
                </Tooltip>
              ) : null}
            </Group>

            <Group justify="space-between" align="flex-end" mt="sm" gap="xs">
              <div>
                <Group gap={8} align="center">
                  <Text fw={700} size="lg">{l.price != null ? `${formatPrice(l.price)}${l.deal === 'kiralik' ? ' / ay' : ''}` : 'Fiyat girilmemiş'}</Text>
                  {!!l.price_delta_pct && (
                    <Tooltip label={`İlk fiyat: ${formatPrice(l.first_price)} · ${l.price_changes} revizyon`}>
                      <Badge size="sm" variant="light" color={l.price_delta_pct < 0 ? 'lime' : 'red'}>{l.price_delta_pct < 0 ? '↓' : '↑'} {pctText(l.price_delta_pct)}</Badge>
                    </Tooltip>
                  )}
                </Group>
                {l.per_m2 != null && (
                  <Text size="xs" c="dimmed">
                    {formatPrice(l.per_m2)} / m²{l.market_avg_m2 != null && ` · bölge ort. ${formatPrice(l.market_avg_m2)}`}
                  </Text>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <Text size="sm" fw={600}>{l.age_days} gün{l.active ? 'dür yayında' : ' yayında kaldı'}</Text>
                <Group gap={4} justify="flex-end" wrap="nowrap">
                  <IconPhone size={12} color="var(--mantine-color-dimmed)" />
                  <Text size="xs" c="dimmed">30 günde {l.calls_30d} arama</Text>
                </Group>
              </div>
            </Group>

            {l.flags.length > 0 && (
              <Group gap={6} mt="sm">
                {l.flags.map((f) => <Badge key={f} size="sm" radius="sm" variant="light" color={healthColor(l.health)} tt="none" fw={500}>{f}</Badge>)}
              </Group>
            )}

            <Group justify="space-between" mt="sm" gap="xs">
              <Text size="xs" c="dimmed" truncate style={{ minWidth: 0, flex: '1 1 90px' }}>{l.user_name ?? 'Danışmanı yok'}</Text>
              <Group gap={2}>
                {l.url && <Tooltip label="İlanı aç"><ActionIcon component="a" href={l.url} target="_blank" rel="noreferrer" variant="subtle" color="gray" aria-label={`${l.ref} ilanını aç`}><IconExternalLink size={18} /></ActionIcon></Tooltip>}
                <ShareButton listingId={l.id} title={l.title} />
                <Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconHistory size={15} />} onClick={() => setHistory(l)}>Geçmiş</Button>
                {canEdit(l) && <Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconPencil size={15} />} onClick={() => setDraft(l)}>Düzenle</Button>}
                {canEdit(l) && (l.active
                  ? <Button size="compact-sm" variant="subtle" color="red" leftSection={<IconSquareX size={15} />} onClick={() => askClose(l)}>Kapat</Button>
                  : <Button size="compact-sm" variant="subtle" color="lime" leftSection={<IconPlayerPlay size={15} />} loading={busy}
                      onClick={() => act(`/api/listings/${l.id}/reopen`, {}, 'İlan yeniden yayında')}>Yeniden yayına al</Button>)}
              </Group>
            </Group>
          </Paper>
        ))}
      </Stack>

      <Fab label="Yeni ilan" onClick={() => setDraft({})} />
      <ListingForm initial={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); reload(); }} onPhotosChanged={reload} />
      <ListingHistory listing={history} onClose={() => setHistory(null)} />

      <Modal opened={!!closing} onClose={() => setClosing(null)} title="İlanı kapat" centered radius="lg">
        {closing && (
          <Stack>
            <Text size="sm"><Text span fw={600}>{closing.ref} · {closing.title}</Text> yayından kalkacak. Neden kapanıyor?</Text>
            <SegmentedControl fullWidth orientation="vertical" value={reason} onChange={setReason} data={CLOSE_REASONS} />
            <Text size="xs" c="dimmed">Kapanan ilanı daha sonra "Kapananlar" listesinden yeniden yayına alabilirsiniz.</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setClosing(null)}>Vazgeç</Button>
              <Button color="red" loading={busy} onClick={() => act(`/api/listings/${closing.id}/close`, { reason }, 'İlan kapatıldı')}>İlanı kapat</Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
