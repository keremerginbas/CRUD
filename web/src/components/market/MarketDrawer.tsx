import { Anchor, Badge, Button, Drawer, Group, Paper, Skeleton, Stack, Switch, Table, Text, Textarea, UnstyledButton } from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { modals } from '@mantine/modals';
import { IconExternalLink } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { formatDate } from '../../format';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import {
  CATEGORY_COLORS, CATEGORY_LABELS, DEAL_LABELS, SELLER_LABELS, ageText, money, placeText, positionText, sizeText, sourceLabel,
  type Follow, type MarketDetail,
} from './shared';
import { Thumb } from './Thumb';

const pad = (n: number) => String(n).padStart(2, '0');
// Sunucudaki UTC saat → tarih seçicinin beklediği yerel "YYYY-MM-DD HH:mm:ss"
const toPicker = (sqlUtc: string | null) => {
  if (!sqlUtc) return null;
  const d = new Date(`${sqlUtc.replace(' ', 'T')}Z`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
};

// Pazar ilanının ayrıntısı: bilgiler, fiyat geçmişi, benzer ilanlar ve kişisel takip
export function MarketDrawer({ id, canDelete, onClose, onOpen, onChanged }: {
  id: number | null; canDelete: boolean; onClose: () => void; onOpen: (id: number) => void; onChanged: () => void;
}) {
  const detail = useLoad(() => (id ? api<MarketDetail>(`/api/market/${id}`) : Promise.resolve(null)), [id]);
  const l = detail.data && detail.data.id === id ? detail.data : null;
  const [favorite, setFavorite] = useState(false);
  const [note, setNote] = useState('');
  const [remind, setRemind] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFavorite(!!l?.follow?.favorite); setNote(l?.follow?.note ?? ''); setRemind(toPicker(l?.follow?.remind_at ?? null));
  }, [l]);

  const save = async () => {
    if (!l) return;
    setSaving(true);
    try {
      await api<{ follow: Follow | null }>(`/api/market/${l.id}/follow`, {
        method: 'PUT', body: { favorite, note, remind_at: remind ? new Date(remind.replace(' ', 'T')).toISOString() : null },
      });
      toastOk('Takip bilgisi kaydedildi');
      detail.reload();
      onChanged();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };
  const remove = () => l && modals.openConfirmModal({
    title: 'Pazar ilanını sil', centered: true,
    children: <Text size="sm">Bu ilan, fiyat geçmişi ve herkesin takip notlarıyla birlikte silinir. Geri alınamaz.</Text>,
    labels: { confirm: 'Sil', cancel: 'Vazgeç' }, confirmProps: { color: 'red' },
    onConfirm: async () => {
      try { await api(`/api/market/${l.id}`, { method: 'DELETE' }); toastOk('İlan silindi'); onChanged(); onClose(); } catch (e) { toastError(e); }
    },
  });

  const pos = positionText(l?.pos_pct ?? null);
  const facts: [string, string | null][] = l ? [
    ['Yer', placeText(l) || null], ['Oda · m²', sizeText(l) || null], ['Fiyat', money(l.price, l.currency) || null],
    ['m² fiyatı', l.per_m2 ? money(l.per_m2, l.currency) : null], ['Bölge m² ortalaması', l.district_avg_m2 ? money(l.district_avg_m2) : null],
    ['İlk fiyat', l.first_price && l.first_price !== l.price ? money(l.first_price, l.currency) : null],
    ['İlk görülme', formatDate(l.first_seen_at)], ['Son görülme', formatDate(l.last_seen_at)],
    ['Yayından kalkış', l.removed_at ? formatDate(l.removed_at) : null], ['İlan no', l.source_ref],
    ...Object.entries(l.details),
  ] : [];

  return (
    <Drawer opened={id !== null} onClose={onClose} position="right" size="md" title="Pazar ilanı">
      {!l && detail.loading && <Stack>{[1, 2, 3].map((i) => <Skeleton key={i} h={90} radius={16} />)}</Stack>}
      {!l && detail.error && <Text c="red.4">{detail.error}</Text>}
      {l && (
        <Stack gap="md">
          {l.thumb_url && (
            <div>
              <Thumb url={l.thumb_url} size="large" />
              <Text size="xs" c="dimmed" mt={6}>Görsel yalnızca ofis içi kullanım içindir.</Text>
            </div>
          )}
          <div>
            <Text fw={700} fz="lg" style={{ overflowWrap: 'anywhere' }}>{l.title}</Text>
            <Group gap={6} mt={6}>
              <Badge size="sm" variant="light" color={CATEGORY_COLORS[l.category]}>{CATEGORY_LABELS[l.category]}</Badge>
              <Badge size="sm" variant="light" color="gray">{DEAL_LABELS[l.deal]}</Badge>
              <Badge size="sm" variant="outline" color="gray">{sourceLabel(l.source)}</Badge>
              {l.seller_type !== 'bilinmiyor' && <Badge size="sm" variant="light" color="xre">{SELLER_LABELS[l.seller_type]}</Badge>}
              {l.status === 'pasif' ? <Badge size="sm" color="red" variant="light">Yayından kalktı</Badge> : <Badge size="sm" color="lime" variant="light">{ageText(l.age_days)}</Badge>}
              {l.relisted_count > 0 && <Badge size="sm" color="yellow" variant="light">{l.relisted_count} kez yeniden yayında</Badge>}
              {pos && <Badge size="sm" color={pos.color} variant="light">{pos.label}</Badge>}
            </Group>
            {l.url && (
              <Anchor href={l.url} target="_blank" rel="noopener noreferrer" size="sm" mt={8} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <IconExternalLink size={14} /> İlanı yeni sekmede aç
              </Anchor>
            )}
          </div>

          <Paper p="sm" radius="lg" className="card">
            <Table withRowBorders={false} verticalSpacing={4} layout="fixed">
              <Table.Tbody>
                {facts.filter(([, v]) => v).map(([k, v]) => (
                  <Table.Tr key={k}>
                    <Table.Td w="45%"><Text size="sm" c="dimmed">{k}</Text></Table.Td>
                    <Table.Td><Text size="sm" style={{ overflowWrap: 'anywhere' }}>{v}</Text></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Paper>

          <Paper p="md" radius="lg" className="card">
            <Text fw={600} mb="xs">Takibim</Text>
            <Stack gap="sm">
              <Switch label="Favorilerime ekle" checked={favorite} onChange={(e) => setFavorite(e.currentTarget.checked)} />
              <Textarea label="Notum" description="Yalnızca siz görürsünüz" autosize minRows={2} maxRows={6} maxLength={500} value={note}
                onChange={(e) => setNote(e.currentTarget.value)} />
              <DateTimePicker label="Hatırlatma tarihi" clearable value={remind} onChange={setRemind} valueFormat="DD.MM.YYYY HH:mm" placeholder="Tarih seçin" />
              <Group justify="flex-end"><Button onClick={save} loading={saving}>Kaydet</Button></Group>
            </Stack>
          </Paper>

          <Paper p="md" radius="lg" className="card">
            <Text fw={600} mb="xs">Fiyat geçmişi</Text>
            {!l.prices.length && <Text size="sm" c="dimmed">Fiyat bilgisi yok.</Text>}
            <Stack gap={6}>
              {l.prices.map((p, i) => {
                const prev = l.prices[i - 1]?.price;
                const diff = prev ? Math.round((p.price / prev - 1) * 1000) / 10 : 0;
                return (
                  <Group key={p.id} justify="space-between" wrap="nowrap" gap="xs">
                    <Text size="sm" c="dimmed">{formatDate(p.seen_at)}</Text>
                    <Group gap={6} wrap="nowrap">
                      {diff !== 0 && <Badge size="sm" variant="light" color={diff < 0 ? 'lime' : 'red'}>{diff < 0 ? '↓' : '↑'} %{Math.abs(diff).toLocaleString('tr-TR')}</Badge>}
                      <Text size="sm" fw={600} className="nowrap">{money(p.price, l.currency)}</Text>
                    </Group>
                  </Group>
                );
              })}
            </Stack>
          </Paper>

          <div>
            <Text fw={600} mb="xs">Benzer ilanlar</Text>
            {!l.similar.length && <Text size="sm" c="dimmed">Aynı ilçede benzer ilan yok.</Text>}
            <Stack gap="xs">
              {l.similar.map((s) => (
                <UnstyledButton key={s.id} className="row-card" onClick={() => onOpen(s.id)}>
                  {l.similar.some((x) => x.thumb_url) && <Thumb url={s.thumb_url} size="tiny" />}
                  <div className="row-main">
                    <Text fw={600} size="sm" truncate>{s.title}</Text>
                    <Text size="xs" c="dimmed" truncate>{[sizeText(s), money(s.price, s.currency), s.per_m2 ? `${money(s.per_m2, s.currency)}/m²` : null].filter(Boolean).join(' · ')}</Text>
                  </div>
                </UnstyledButton>
              ))}
            </Stack>
          </div>

          {canDelete && <Button variant="subtle" color="red" onClick={remove}>İlanı sil</Button>}
        </Stack>
      )}
    </Drawer>
  );
}
