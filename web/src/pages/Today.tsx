import { Badge, Button, Collapse, Group, Paper, Progress, Select, SimpleGrid, Skeleton, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import {
  IconArrowRight, IconBuildingStore, IconCalendarEvent, IconCheck, IconChevronDown, IconChevronUp, IconMessage, IconPhone, IconPhoneCheck,
  IconPhoneIncoming, IconPhoneOff, IconPhoneOutgoing, IconSun, IconUserSearch, type Icon,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { maskedCall, toastError } from '../components/maskedCall';
import { Empty } from '../components/Row';
import { SmsDialog, type SmsTarget } from '../components/SmsDialog';
import { MANAGERS, useSession } from '../session';
import type { User } from '../types';

type Kind = 'missed' | 'callback' | 'appointment' | 'buyer' | 'listing';
type TodayItem = {
  key: string; kind: Kind; title: string; subtitle: string; reason: string; phone: string | null;
  contact_id: number | null; call_id: number | null; appointment_id: number | null; buyer_id: number | null; listing_id: number | null;
  score: number; done: boolean;
};
type Kpis = {
  calls_today: number; answered_today: number; missed_today: number; appointments_today: number;
  callbacks_open: number; buyers_due: number; aging_listings: number;
};
type TodayData = { day: string; user_id: number; name: string; kpis: Kpis; items: TodayItem[]; done_count: number; total_count: number };

// İş türü: rozet yazısı, rengi, özet cümlesindeki adı ve ilgili sayfa
const KINDS: Record<Kind, { label: string; color: string; noun: string; icon: Icon; link: (i: TodayItem) => [string, string] }> = {
  appointment: { label: 'Randevu', color: 'xre', noun: 'randevu', icon: IconCalendarEvent, link: () => ['#/randevular', 'Randevular'] },
  missed: { label: 'Cevapsız arama', color: 'red', noun: 'cevapsız arama', icon: IconPhoneOff, link: (i) => [`#/arama/${i.call_id}`, 'Arama'] },
  callback: { label: 'Geri arama', color: 'orange', noun: 'geri arama', icon: IconPhoneOutgoing, link: (i) => [`#/arama/${i.call_id}`, 'Arama'] },
  buyer: { label: 'Alıcı takibi', color: 'lime', noun: 'alıcı takibi', icon: IconUserSearch, link: () => ['#/portfoy/alicilar', 'Alıcılar'] },
  listing: { label: 'Eskiyen ilan', color: 'gray', noun: 'eskiyen ilan', icon: IconBuildingStore, link: () => ['#/portfoy', 'Portföy'] },
};
const KPI_CARDS: [keyof Kpis, string, Icon, string][] = [
  ['calls_today', 'Bugünkü arama', IconPhone, 'var(--mantine-color-xre-4)'],
  ['answered_today', 'Görüşülen', IconPhoneCheck, 'var(--mantine-color-lime-5)'],
  ['missed_today', 'Cevapsız', IconPhoneOff, 'var(--mantine-color-red-5)'],
  ['appointments_today', 'Bugünkü randevu', IconCalendarEvent, 'var(--mantine-color-xre-4)'],
  ['callbacks_open', 'Geri aranacak', IconPhoneIncoming, 'var(--mantine-color-orange-5)'],
  ['buyers_due', 'Alıcı takibi', IconUserSearch, 'var(--mantine-color-lime-5)'],
  ['aging_listings', 'Eskiyen ilan', IconBuildingStore, 'var(--mantine-color-gray-5)'],
];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
}
// "Bugün sizi 5 iş bekliyor: 2 randevu, 2 cevapsız arama ve 1 alıcı takibi."
function summary(items: TodayItem[], total: number) {
  const pending = items.filter((i) => !i.done);
  if (!total) return 'Bugün için bekleyen iş yok. Yeni aramalar ve randevular burada görünür.';
  if (!pending.length) return 'Bugünün bütün işleri tamamlandı. Elinize sağlık!';
  const parts = (Object.keys(KINDS) as Kind[])
    .map((k) => [pending.filter((i) => i.kind === k).length, KINDS[k].noun] as const)
    .filter(([n]) => n).map(([n, noun]) => `${n} ${noun}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ve ${parts.at(-1)}` : parts[0];
  return `Bugün sizi ${pending.length} iş bekliyor: ${list}.`;
}

function ItemCard({ item, readOnly, onToggle, onSms }: { item: TodayItem; readOnly: boolean; onToggle: () => void; onSms: () => void }) {
  const kind = KINDS[item.kind];
  const [href, linkLabel] = kind.link(item);
  const phone = item.phone;
  return (
    <Paper p="md" radius="lg" className="card" style={{ opacity: item.done ? 0.65 : 1 }}>
      <Stack gap="sm">
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <span className="stat-icon" style={{ '--stat-color': `var(--mantine-color-${kind.color}-5)`, flex: 'none' } as React.CSSProperties}>
            <kind.icon size={18} stroke={1.8} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Badge size="sm" variant="light" color={kind.color} mb={4}>{kind.label}</Badge>
            <Text fw={600} td={item.done ? 'line-through' : undefined} style={{ overflowWrap: 'anywhere' }}>{item.title}</Text>
            {item.subtitle && <Text size="sm" c="dimmed" lineClamp={2} style={{ overflowWrap: 'anywhere' }}>{item.subtitle}</Text>}
            <Text size="sm" mt={4} style={{ overflowWrap: 'anywhere' }}>{item.reason}</Text>
          </div>
        </Group>
        <Group gap="xs">
          {phone && (
            <Button size="xs" color="lime" variant="light" leftSection={<IconPhone size={15} />}
              onClick={() => maskedCall({ contactId: item.contact_id ?? undefined, phone, name: item.title })}>Ara</Button>
          )}
          {phone && <Button size="xs" variant="light" leftSection={<IconMessage size={15} />} onClick={onSms}>SMS</Button>}
          {item.contact_id != null && <Button size="xs" variant="subtle" component="a" href={`#/kisi/${item.contact_id}`}>Kişi kartı</Button>}
          <Button size="xs" variant="subtle" component="a" href={href} rightSection={<IconArrowRight size={14} />}>{linkLabel}</Button>
          {!readOnly && (
            <Button size="xs" ml="auto" color={item.done ? 'gray' : 'lime'} variant={item.done ? 'default' : 'filled'} aria-pressed={item.done}
              leftSection={item.done ? undefined : <IconCheck size={15} />} onClick={onToggle}>{item.done ? 'Geri al' : 'Tamam'}</Button>
          )}
          {readOnly && item.done && <Badge ml="auto" color="lime" variant="light">Tamamlandı</Badge>}
        </Group>
      </Stack>
    </Paper>
  );
}

export function Today() {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const [userId, setUserId] = useState<string | null>(null); // yönetici başka bir danışmanın gününe bakıyorsa
  const [users, setUsers] = useState<User[]>([]);
  const [sms, setSms] = useState<SmsTarget | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wantsOther = !!userId && userId !== String(me?.id);
  // Ekrandaki veri kimin günüyse ona göre davranılır (seçim değişip yeni veri gelene kadar eski veri ekranda kalır)
  const viewingOther = data ? data.user_id !== me?.id : wantsOther;
  const path = `/api/today${wantsOther ? `?user_id=${userId}` : ''}`;
  const loadSeq = useRef(0);  // yalnızca en son başlatılan yüklemenin cevabı ekrana yazılır
  const saving = useRef(0);   // süren "Tamam" kayıtları; bitmeden gelen liste eski olabilir

  const reload = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const fresh = await api<TodayData>(path);
      if (seq !== loadSeq.current || saving.current > 0) return; // araya yeni yükleme ya da işaretleme girdi: bu cevap eskidi
      setData(fresh);
      setError(null);
    } catch (e) {
      if (seq === loadSeq.current) setError((e as Error).message);
    }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => { if (isManager) api<User[]>('/api/users').then(setUsers).catch(() => {}); }, [isManager]);
  // Dakikada bir kendiliğinden yenilenir
  useEffect(() => { const t = setInterval(reload, 60_000); return () => clearInterval(t); }, [reload]);

  const userOptions = useMemo(() => users.filter((u) => u.status !== 'pending').map((u) => ({ value: String(u.id), label: u.id === me?.id ? `${u.name} (ben)` : u.name })), [users, me]);
  const pending = data?.items.filter((i) => !i.done) ?? [];
  const done = data?.items.filter((i) => i.done) ?? [];

  const toggle = async (item: TodayItem) => {
    const next = !item.done;
    // Önce ekranda işaretle, sunucu kabul etmezse geri al
    const apply = (value: boolean) => setData((d) => {
      if (!d) return d;
      const items = d.items.map((i) => (i.key === item.key ? { ...i, done: value } : i));
      return { ...d, items, done_count: items.filter((i) => i.done).length };
    });
    if (viewingOther) return; // işaret yalnızca kişinin kendi gününe yazılır
    saving.current += 1;
    loadSeq.current += 1; // yolda olan yenilemenin cevabı bu işareti geri almasın
    apply(next);
    try { await api('/api/today/done', { method: 'PUT', body: { key: item.key, done: next } }); }
    catch (e) { apply(!next); toastError(e); }
    finally {
      saving.current -= 1;
      if (saving.current === 0) reload(); // kayıt bitti: sunucudaki son durumla eşitle
    }
  };
  const card = (item: TodayItem) => (
    <ItemCard key={item.key} item={item} readOnly={viewingOther} onToggle={() => toggle(item)}
      onSms={() => item.phone && setSms({ contactId: item.contact_id, name: item.title, phone: item.phone })} />
  );

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" gap="sm">
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <Title order={2} style={{ overflowWrap: 'anywhere' }}>
            {viewingOther ? `${data?.name ?? 'Danışman'}: bugün` : `${greeting()}${me ? `, ${me.name}` : ''}`}
          </Title>
          {data && <Text c="dimmed" mt={4}>{summary(data.items, data.total_count)}</Text>}
        </div>
        {isManager && userOptions.length > 0 && (
          <Select aria-label="Kimin günü" placeholder="Bir danışmanın gününe bak" data={userOptions} value={userId} onChange={setUserId}
            clearable searchable w={{ base: '100%', xs: 260 }} nothingFoundMessage="Bulunamadı" />
        )}
      </Group>

      {error && <Text c="red.5">{error}</Text>}
      {!data ? (!error && <Skeleton h={360} radius="lg" />) : (
        <>
          <SimpleGrid cols={{ base: 2, sm: 4, lg: 7 }} spacing="sm">
            {KPI_CARDS.map(([key, label, I, color]) => (
              <div key={key} className="stat" style={{ '--stat-color': color } as React.CSSProperties}>
                <Group justify="space-between" align="flex-start" wrap="nowrap">
                  <span className="stat-icon"><I size={18} stroke={1.8} /></span>
                  <Text fz={28} fw={600} lh={1} c={key === 'missed_today' && data.kpis[key] ? 'red.4' : undefined}>{data.kpis[key]}</Text>
                </Group>
                <Text size="sm" c="dimmed" mt="sm">{label}</Text>
              </div>
            ))}
          </SimpleGrid>

          <Stack gap="sm">
            <Group justify="space-between" align="baseline">
              <Text fz={20} fw={600}>Bugün önce bunlar</Text>
              {data.total_count > 0 && <Text size="sm" c="dimmed">{data.done_count}/{data.total_count} tamamlandı</Text>}
            </Group>
            {data.total_count > 0 && (
              <Progress value={(data.done_count / data.total_count) * 100} color="lime" radius="xl" size="sm"
                aria-label={`${data.total_count} işten ${data.done_count} tanesi tamamlandı`} />
            )}

            {!pending.length && (
              <Empty icon={data.total_count ? IconCheck : IconSun} title={data.total_count ? 'Bugünün bütün işleri tamamlandı.' : 'Bugün için bekleyen iş yok'} />
            )}
            {pending.map(card)}

            {done.length > 0 && (
              <>
                <UnstyledButton onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} py={6}>
                  <Group gap={6}>
                    {showDone ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
                    <Text size="sm" fw={600} c="dimmed">Tamamlananlar ({done.length})</Text>
                  </Group>
                </UnstyledButton>
                <Collapse expanded={showDone}><Stack gap="sm">{done.map(card)}</Stack></Collapse>
              </>
            )}
          </Stack>
        </>
      )}

      <SmsDialog opened={!!sms} onClose={() => setSms(null)} target={sms} />
    </Stack>
  );
}
