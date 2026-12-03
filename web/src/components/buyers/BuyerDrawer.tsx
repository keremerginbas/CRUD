import { ActionIcon, Badge, Button, Drawer, Group, Paper, SegmentedControl, Skeleton, Stack, Text, Tooltip } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconExternalLink, IconMessage, IconPencil, IconPhone, IconUser } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../../api';
import { formatDate } from '../../format';
import { useLoad } from '../../useLoad';
import { formatPrice } from '../ListingPicker';
import { SmsDialog } from '../SmsDialog';
import { maskedCall, toastError, toastOk } from '../maskedCall';
import {
  FOLLOW_DAYS, MATCH_STATES, STATUS_COLORS, STATUS_LABELS, criteriaChips, inDays, scoreColor,
  type Buyer, type BuyerMatches, type BuyerStatus, type MatchKind, type MatchRow, type MatchState,
} from './shared';

const priceText = (m: MatchRow) => (m.price == null ? 'Fiyat yok'
  : !m.currency || m.currency === 'TRY' ? formatPrice(m.price) : `${m.price.toLocaleString('tr-TR')} ${m.currency}`);

// Uyan ilan satırı: puan, gerekçeler, fiyat ve alıcının tepkisi
function MatchCard({ m, kind, onState }: { m: MatchRow; kind: MatchKind; onState: (kind: MatchKind, m: MatchRow, s: MatchState | null) => void }) {
  const place = [m.district, m.neighborhood].filter(Boolean).join(' / ');
  return (
    <Paper className="card" radius="lg" p="sm" style={{ opacity: m.state === 'ilgilenmedi' ? 0.5 : 1 }}>
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <Tooltip label="Uyum puanı"><Badge color={scoreColor(m.score)} variant="light" size="lg" style={{ flex: 'none' }}>{m.score}</Badge></Tooltip>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600} size="sm" lineClamp={2}>{m.ref ? `${m.ref} · ` : ''}{m.title}</Text>
          <Text size="sm">{priceText(m)}</Text>
          <Text size="xs" c="dimmed">{[place, m.rooms, m.area ? `${m.area.toLocaleString('tr-TR')} m²` : '', m.user_name ?? m.source].filter(Boolean).join(' · ')}</Text>
          {!!m.reasons.length && <Text size="xs" c="dimmed" mt={2}>{m.reasons.join(' · ')}</Text>}
        </div>
        {m.url && /^https?:\/\//i.test(m.url) && (
          <ActionIcon component="a" href={m.url} target="_blank" rel="noreferrer" variant="subtle" color="gray" aria-label="İlanı aç"><IconExternalLink size={18} /></ActionIcon>
        )}
      </Group>
      <Group gap={6} mt="xs">
        {MATCH_STATES.map((s) => (
          <Button key={s.value} size="compact-xs" radius="xl" color={s.color} variant={m.state === s.value ? 'filled' : 'light'}
            aria-pressed={m.state === s.value} onClick={() => onState(kind, m, m.state === s.value ? null : s.value)}>{s.label}</Button>
        ))}
      </Group>
    </Paper>
  );
}

// Alıcının ayrıntısı: aradığı ev, hızlı işlemler ve uyan ilanlar
export function BuyerDrawer({ buyerId, version, onClose, onEdit, onChanged }: {
  buyerId: number | null; version: number; onClose: () => void; onEdit: (b: Buyer) => void; onChanged: () => void;
}) {
  const { data, error, setData, reload } = useLoad<BuyerMatches | null>(
    () => (buyerId ? api<BuyerMatches>(`/api/buyers/${buyerId}/matches`) : Promise.resolve(null)), [buyerId, version]);
  const [smsOpen, sms] = useDisclosure(false);
  const [busy, setBusy] = useState(false);
  // Başka alıcıya geçerken eski alıcının bilgisi görünmesin
  const b = data && data.buyer.id === buyerId ? data.buyer : null;

  const update = async (patch: Record<string, unknown>, message: string) => {
    if (!b) return;
    setBusy(true);
    try {
      await api(`/api/buyers/${b.id}`, { method: 'PUT', body: patch });
      toastOk(message);
      await reload();
      onChanged();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const setState = async (kind: MatchKind, m: MatchRow, status: MatchState | null) => {
    if (!b) return;
    try {
      await api(`/api/buyers/${b.id}/matches`, { method: 'PUT', body: { kind, target_id: m.id, status } });
      const patch = (rows: MatchRow[]) => rows.map((r) => (r.id === m.id ? { ...r, state: status } : r));
      // Güncel veri üstünden değiştirilir: art arda iki işaret birbirini ezmesin
      setData((cur) => cur && (kind === 'listing' ? { ...cur, office: patch(cur.office) } : { ...cur, market: patch(cur.market) }));
      onChanged();
    } catch (e) { toastError(e); }
  };

  const lists: [MatchKind, string, MatchRow[], string][] = b && data ? [
    ['listing', 'Ofis portföyü', data.office, 'Ofis portföyünde bu alıcıya uyan ilan yok. Ölçütleri biraz genişletmeyi deneyin.'],
    ['market', 'Pazar ilanları', data.market, 'Pazar ilanlarında uyan yok. Pazar sekmesinden yeni ilan aktarıldıkça burada görünür.'],
  ] : [];

  return (
    <Drawer opened={buyerId !== null} onClose={onClose} position="right" size="lg" padding="md"
      title={b ? <Group gap="xs"><Text fw={700} size="lg">{b.name}</Text><Badge variant="light" color={STATUS_COLORS[b.status]}>{STATUS_LABELS[b.status]}</Badge></Group> : 'Alıcı'}>
      {error && <Text c="red.5" ta="center" py="xl">{error}</Text>}
      {!b && !error && <Stack>{[1, 2, 3].map((i) => <Skeleton key={i} h={90} radius="lg" />)}</Stack>}
      {b && (
        <Stack gap="md">
          <div>
            {(b.phone || b.owner_name) && <Text c="dimmed" size="sm" mb={6}>{[b.phone, b.owner_name].filter(Boolean).join(' · ')}</Text>}
            <Group gap={6}>
              {criteriaChips(b).map((c) => <Badge key={c} variant="light" color="gray" maw="100%" style={{ textTransform: 'none' }}>{c}</Badge>)}
            </Group>
            {b.note && <Text size="sm" mt="xs" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{b.note}</Text>}
          </div>

          <Group gap="xs">
            {b.phone && <Button leftSection={<IconPhone size={18} />} onClick={() => maskedCall({ contactId: b.contact_id ?? undefined, phone: b.phone!, name: b.name })}>Ara</Button>}
            {b.phone && <Button variant="light" color="gray" leftSection={<IconMessage size={18} />} onClick={sms.open}>SMS</Button>}
            {b.contact_id && <Button component="a" href={`#/kisi/${b.contact_id}`} variant="light" color="gray" leftSection={<IconUser size={18} />}>Kişi kartı</Button>}
            <Button variant="light" color="gray" leftSection={<IconPencil size={18} />} onClick={() => onEdit(b)}>Düzenle</Button>
          </Group>
          {!b.phone && <Text size="sm" c="dimmed">Telefon girilmemiş; aramak için alıcıyı düzenleyip numara ekleyin.</Text>}

          <Paper className="card" radius="lg" p="md">
            <Stack gap="sm">
              <div>
                <Text size="sm" fw={600} mb={6}>Durum</Text>
                <SegmentedControl fullWidth size="xs" disabled={busy} value={b.status}
                  onChange={(v) => update({ status: v as BuyerStatus }, 'Durum güncellendi')}
                  data={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
              </div>
              <div>
                <Group gap="xs" mb={6}>
                  <Text size="sm" fw={600}>Sonraki takip</Text>
                  {b.follow_due && <Badge color="orange" variant="light">Takip zamanı geldi</Badge>}
                </Group>
                <Text size="sm" c="dimmed" mb={6}>{b.next_follow_at ? formatDate(b.next_follow_at) : 'Takip günü belirlenmedi.'}</Text>
                <Group gap={6}>
                  {FOLLOW_DAYS.map((n) => (
                    <Button key={n} size="compact-sm" variant="light" disabled={busy}
                      onClick={() => update({ next_follow_at: inDays(n).toISOString() }, `${n} gün sonra hatırlatılacak`)}>+{n} gün</Button>
                  ))}
                  {b.next_follow_at && <Button size="compact-sm" variant="subtle" color="gray" disabled={busy} onClick={() => update({ next_follow_at: null }, 'Takip kaldırıldı')}>Kaldır</Button>}
                </Group>
              </div>
            </Stack>
          </Paper>

          {lists.map(([kind, title, rows, empty]) => (
            <Stack key={kind} gap="xs">
              <Group gap="xs"><Text fw={600}>{title}</Text><Badge variant="light" color={rows.length ? 'lime' : 'gray'}>{rows.length}</Badge></Group>
              {!rows.length && <Text size="sm" c="dimmed">{empty}</Text>}
              {rows.map((m) => <MatchCard key={m.id} m={m} kind={kind} onState={setState} />)}
            </Stack>
          ))}
        </Stack>
      )}
      <SmsDialog opened={smsOpen} onClose={sms.close} target={b?.phone ? { contactId: b.contact_id, name: b.name, phone: b.phone } : null} />
    </Drawer>
  );
}
