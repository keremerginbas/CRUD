import { Badge, Button, Group, SegmentedControl, Select, Skeleton, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch, IconUserSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../api';
import { Fab } from '../components/Fab';
import { Empty } from '../components/Row';
import { BuyerDrawer } from '../components/buyers/BuyerDrawer';
import { BuyerForm } from '../components/buyers/BuyerForm';
import { STATUS_COLORS, STATUS_LABELS, criteriaChips, type Buyer } from '../components/buyers/shared';
import { MANAGERS, useSession } from '../session';
import { useLoad } from '../useLoad';

const STATUS_FILTER = [...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })), { value: 'hepsi', label: 'Hepsi' }];

// Alıcılar: ev arayan müşteriler, aradıkları ve onlara uyan ilanlar
export function Buyers() {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const [scope, setScope] = useState('mine');
  const [status, setStatus] = useState('aktif');
  const [q, setQ] = useState('');
  const [query] = useDebouncedValue(q.trim(), 250);
  const list = useLoad(() => api<Buyer[]>(`/api/buyers?scope=${isManager ? scope : 'mine'}&status=${status}&q=${encodeURIComponent(query)}`), [isManager, scope, status, query]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [form, setForm] = useState<{ buyer: Buyer | null } | null>(null);
  // Düzenleme sonrası açık çekmece de yenilensin
  const [version, setVersion] = useState(0);

  const rows = list.data ?? [];
  const filtered = !!query || status !== 'aktif';

  return (
    <Stack gap="md">
      <Group gap="xs">
        {isManager && (
          <SegmentedControl value={scope} onChange={setScope} radius="xl" size="xs"
            data={[{ value: 'mine', label: 'Benim' }, { value: 'all', label: 'Tüm ofis' }]} />
        )}
        <Select aria-label="Durum" value={status} onChange={(v) => setStatus(v ?? 'aktif')} allowDeselect={false} data={STATUS_FILTER} w={130} size="sm" />
        <TextInput value={q} onChange={(e) => setQ(e.currentTarget.value)} leftSection={<IconSearch size={16} />} maxLength={80}
          placeholder="Ad, telefon ya da semt" aria-label="Alıcı ara" style={{ flex: '1 1 180px', minWidth: 0 }} />
      </Group>

      <Stack gap="xs">
        {list.error && <Text c="red.5" ta="center" py="md">{list.error}</Text>}
        {list.loading && !list.data && [1, 2, 3].map((i) => <Skeleton key={i} h={96} radius={16} />)}
        {list.data && !rows.length && (
          <Empty icon={IconUserSearch} title={filtered ? 'Bu süzgece uyan alıcı yok.' : 'Henüz alıcınız yok. Ev arayan müşterinizi ve ne aradığını ekleyin; uyan ilanları biz gösterelim.'}>
            {!filtered && <Button variant="light" onClick={() => setForm({ buyer: null })}>Alıcı ekle</Button>}
          </Empty>
        )}
        {rows.map((b) => (
          <UnstyledButton key={b.id} className="card" p="md" w="100%" onClick={() => setOpenId(b.id)} aria-label={`${b.name} ayrıntısı`}
            style={{ opacity: b.status === 'aktif' ? 1 : 0.6 }}>
            <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
              <div style={{ minWidth: 0 }}>
                <Text fw={600} truncate>{b.name}</Text>
                <Text size="sm" c="dimmed" truncate>{[b.phone ?? 'Telefon yok', scope === 'all' && isManager ? b.owner_name ?? 'Danışmanı yok' : ''].filter(Boolean).join(' · ')}</Text>
              </div>
              <Stack gap={4} align="flex-end" style={{ flex: 'none' }}>
                {b.status === 'aktif'
                  ? <Badge variant="light" color={b.match_count ? 'lime' : 'gray'}>{b.match_count ? `${b.match_count} uygun ilan` : 'Uygun ilan yok'}</Badge>
                  : <Badge variant="light" color={STATUS_COLORS[b.status]}>{STATUS_LABELS[b.status]}</Badge>}
                {b.follow_due && <Badge color="orange" variant="light">Takip zamanı geldi</Badge>}
              </Stack>
            </Group>
            <Group gap={6} mt="xs">
              {criteriaChips(b).map((c) => <Badge key={c} size="sm" variant="light" color="gray" maw="100%" style={{ textTransform: 'none' }}>{c}</Badge>)}
            </Group>
          </UnstyledButton>
        ))}
      </Stack>

      <Fab label="Yeni alıcı" onClick={() => setForm({ buyer: null })} />

      <BuyerDrawer version={version} buyerId={openId} onClose={() => setOpenId(null)} onEdit={(b) => setForm({ buyer: b })} onChanged={list.reload} />
      <BuyerForm opened={!!form} buyer={form?.buyer ?? null} onClose={() => setForm(null)}
        onSaved={() => { setForm(null); setVersion((v) => v + 1); list.reload(); }}
        onDeleted={() => { setForm(null); setOpenId(null); list.reload(); }} />
    </Stack>
  );
}
