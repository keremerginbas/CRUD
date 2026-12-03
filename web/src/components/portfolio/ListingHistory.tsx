import { LineChart } from '@mantine/charts';
import { Badge, Drawer, Group, Modal, Paper, Skeleton, Stack, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { formatDate, formatDuration } from '../../format';
import { outcomeOf } from '../../outcomes';
import { MANAGERS, useSession } from '../../session';
import { useLoad } from '../../useLoad';
import { formatPrice } from '../ListingPicker';
import { PhotoImg } from './ListingPhotos';
import { type ListingHistoryData, type ListingPhoto, type PortfolioRow, pctText, shortDay } from './shared';

const MISSED = ['missed', 'failed'];

// İlanın fiyat geçmişi ve ilan için yapılan görüşmeler (sağdan açılan panel)
export function ListingHistory({ listing, onClose }: { listing: PortfolioRow | null; onClose: () => void }) {
  // Büyük fotoğraf açıkken Esc yalnızca fotoğrafı kapatsın, arkadaki paneli değil
  const [photoOpen, setPhotoOpen] = useState(false);
  return (
    <Drawer opened={!!listing} onClose={onClose} position="right" size="md" title={listing ? `${listing.ref} · Geçmiş` : ''}
      closeOnEscape={!photoOpen}>
      {listing && <Body key={listing.id} id={listing.id} onPhotoOpen={setPhotoOpen} />}
    </Drawer>
  );
}

function Body({ id, onPhotoOpen }: { id: number; onPhotoOpen: (open: boolean) => void }) {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const { data, error, reload } = useLoad(() => api<ListingHistoryData>(`/api/listings/${id}/history`), [id]);
  // Bir fotoğraf açılamazsa veriler bir kez yeniden alınır (imzalı adreslerin süresi dolmuş olabilir)
  const refreshed = useRef(false);
  const refresh = () => {
    if (refreshed.current) return;
    refreshed.current = true;
    reload();
  };
  if (error && !data) return <Text c="red.5">{error}</Text>;
  if (!data) return <Stack>{[1, 2, 3].map((i) => <Skeleton key={i} h={60} radius="lg" />)}</Stack>;
  const { listing: l, prices, calls, photos = [] } = data;
  const chart = prices.map((p) => ({ gun: shortDay(p.changed_at).slice(0, 5), Fiyat: p.price }));

  return (
    <Stack gap="lg">
      <div>
        <Text fw={600}>{l.title}</Text>
        <Text size="sm" c="dimmed">{[l.district, l.neighborhood, `${l.age_days} gündür ${l.active ? 'yayında' : 'yayındaydı'}`].filter(Boolean).join(' · ')}</Text>
      </div>

      {photos.length > 0 && <Gallery photos={photos} title={l.ref} onOpenChange={onPhotoOpen} onFail={refresh} />}

      <Paper p="md" radius="lg" className="card">
        <Group justify="space-between" mb="sm">
          <Text fw={600}>Fiyat geçmişi</Text>
          {l.price_delta_pct != null && l.price_delta_pct !== 0 && (
            <Badge variant="light" color={l.price_delta_pct < 0 ? 'lime' : 'red'}>İlk fiyata göre {l.price_delta_pct < 0 ? '↓' : '↑'} {pctText(l.price_delta_pct)}</Badge>
          )}
        </Group>
        {!prices.length && <Text size="sm" c="dimmed">Bu ilan için kayıtlı fiyat yok.</Text>}
        {prices.length > 1 && (
          <LineChart h={140} mb="sm" data={chart} dataKey="gun" series={[{ name: 'Fiyat', color: 'xre.4' }]} curveType="stepAfter" gridAxis="y" tickLine="none"
            withYAxis={false} yAxisProps={{ domain: ['auto', 'auto'] }} valueFormatter={(v) => formatPrice(v)} />
        )}
        <Stack gap={6}>
          {prices.map((p, i) => {
            const prev = prices[i - 1]?.price;
            const diff = prev ? (p.price / prev - 1) * 100 : 0;
            return (
              <Group key={i} justify="space-between" wrap="nowrap" gap="xs">
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" fw={500}>{formatPrice(p.price)} {diff !== 0 && <Text span size="xs" c={diff < 0 ? 'lime.4' : 'red.4'}>{diff < 0 ? '↓' : '↑'} {pctText(diff)}</Text>}</Text>
                  <Text size="xs" c="dimmed" truncate>{i === 0 ? 'İlk fiyat' : 'Revizyon'}{p.user_name ? ` · ${p.user_name}` : ''}</Text>
                </div>
                <Text size="xs" c="dimmed" style={{ flex: 'none' }}>{shortDay(p.changed_at)}</Text>
              </Group>
            );
          }).reverse()}
        </Stack>
      </Paper>

      <Paper p="md" radius="lg" className="card">
        <Group justify="space-between" mb="sm">
          <Text fw={600}>İlan için görüşmeler</Text>
          <Text size="sm" c="dimmed">Son 30 gün: {l.calls_30d}</Text>
        </Group>
        {!calls.length && <Text size="sm" c="dimmed">Bu ilan için henüz arama yok.</Text>}
        <Stack gap={6}>
          {calls.map((c) => {
            const missed = MISSED.includes(c.status);
            const outcome = outcomeOf(c.outcome);
            // Görüşme ayrıntısını yalnızca görüşmeyi yapan danışman ve yöneticiler açabilir; diğerleri için satır tıklanmaz
            const Wrap = isManager || c.user_id === me?.id ? 'a' : 'div';
            return (
              <Wrap key={c.id} {...(Wrap === 'a' ? { href: `#/arama/${c.id}` } : {})} className="row-card" style={{ padding: '8px 12px' }}>
                <div className="row-main">
                  <Text size="sm" fw={600} truncate c={missed ? 'red.4' : undefined}>{c.contact_name ?? c.customer_phone}</Text>
                  <Text size="xs" c="dimmed" truncate>
                    {[missed ? 'Cevapsız' : c.direction === 'inbound' ? 'Gelen' : 'Giden', c.duration_sec ? formatDuration(c.duration_sec) : null, c.user_name].filter(Boolean).join(' · ')}
                  </Text>
                </div>
                <div className="row-meta">
                  <Text size="xs" c="dimmed">{formatDate(c.started_at)}</Text>
                  {outcome && <Badge size="xs" variant="light" color={outcome.color}>{outcome.label}</Badge>}
                </div>
              </Wrap>
            );
          })}
        </Stack>
      </Paper>
    </Stack>
  );
}

// Küçük fotoğraf galerisi: küçük kopyalar görünür, tıklanınca büyük hali pencerede açılır
function Gallery({ photos, title, onOpenChange, onFail }: { photos: ListingPhoto[]; title: string; onOpenChange: (open: boolean) => void; onFail: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = open === null ? null : photos[open] ?? null;
  const isOpen = !!shown;
  useEffect(() => {
    onOpenChange(isOpen);
    return () => onOpenChange(false);
  }, [isOpen, onOpenChange]);
  return (
    <Paper p="md" radius="lg" className="card">
      <Group justify="space-between" mb="sm">
        <Text fw={600}>Fotoğraflar</Text>
        <Text size="sm" c="dimmed">{photos.length} fotoğraf</Text>
      </Group>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 6 }}>
        {photos.map((p, i) => (
          <UnstyledButton key={p.id} onClick={() => setOpen(i)} aria-label={`Fotoğraf ${i + 1}: büyüt`}
            style={{ aspectRatio: '4 / 3', borderRadius: 10, overflow: 'hidden', background: 'var(--mantine-color-dark-6)', border: '1px solid var(--mantine-color-dark-4)' }}>
            <PhotoImg src={p.thumb_url} alt={`Fotoğraf ${i + 1}`} onFail={onFail}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          </UnstyledButton>
        ))}
      </div>
      <Modal opened={!!shown} onClose={() => setOpen(null)} centered radius="lg" size="xl" padding="sm"
        title={open === null ? '' : `${title} · Fotoğraf ${open + 1}/${photos.length}`}>
        {shown && (
          <PhotoImg src={shown.url} alt={`Fotoğraf ${(open ?? 0) + 1}`} lazy={false} onFail={onFail}
            style={{ display: 'block', width: '100%', maxHeight: '75vh', objectFit: 'contain', borderRadius: 10 }} />
        )}
      </Modal>
    </Paper>
  );
}
