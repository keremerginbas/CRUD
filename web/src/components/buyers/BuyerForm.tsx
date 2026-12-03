import { Button, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, TagsInput, Text, TextInput, Textarea } from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { modals } from '@mantine/modals';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { MANAGERS, useSession } from '../../session';
import { SPECIALTY_LABELS, type Specialty } from '../../specialties';
import type { User } from '../../types';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { DEAL_LABELS, FOLLOW_DAYS, inDays, localToIso, splitList, toLocal, utcToLocal, type Buyer, type Deal } from './shared';

type Num = number | string;
type Draft = {
  name: string; phone: string; deal: Deal; category: Specialty; districts: string[]; rooms: string[];
  price_min: Num; price_max: Num; area_min: Num; area_max: Num; note: string; follow: string | null; owner_id: number | null;
};
const ROOM_HINTS = ['1+0', '1+1', '2+1', '3+1', '4+1', '5+1'];
const num = (v: Num) => (v === '' ? null : Number(v));
const draftOf = (b: Buyer | null, me: number | null): Draft => ({
  name: b?.name ?? '', phone: b?.phone ?? '', deal: b?.deal ?? 'satilik', category: b?.category ?? 'konut',
  districts: splitList(b?.districts), rooms: splitList(b?.rooms),
  price_min: b?.price_min ?? '', price_max: b?.price_max ?? '', area_min: b?.area_min ?? '', area_max: b?.area_max ?? '',
  note: b?.note ?? '', follow: b?.next_follow_at ? utcToLocal(b.next_follow_at) : null, owner_id: b ? b.owner_id : me,
});

// Yeni alıcı ekler ya da var olanı düzenler (buyer boşsa yeni kayıt)
export function BuyerForm({ opened, buyer, onClose, onSaved, onDeleted }: {
  opened: boolean; buyer: Buyer | null; onClose: () => void; onSaved: (b: Buyer) => void; onDeleted: () => void;
}) {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const users = useLoad(() => (isManager ? api<User[]>('/api/users') : Promise.resolve([] as User[])), [isManager]);
  const [d, setD] = useState<Draft>(() => draftOf(null, null));
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Draft>) => setD((cur) => ({ ...cur, ...patch }));
  useEffect(() => { if (opened) setD(draftOf(buyer, me?.id ?? null)); }, [opened, buyer, me]);

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        name: d.name, phone: d.phone, deal: d.deal, category: d.category,
        districts: d.districts, rooms: d.category === 'konut' ? d.rooms : [],
        price_min: num(d.price_min), price_max: num(d.price_max), area_min: num(d.area_min), area_max: num(d.area_max),
        note: d.note, next_follow_at: d.follow ? localToIso(d.follow) : null,
        ...(isManager && d.owner_id ? { owner_id: d.owner_id } : {}),
      };
      const saved = await api<Buyer>(buyer ? `/api/buyers/${buyer.id}` : '/api/buyers', { method: buyer ? 'PUT' : 'POST', body });
      toastOk(buyer ? 'Alıcı güncellendi' : 'Alıcı eklendi');
      onSaved(saved);
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };
  const remove = () => buyer && modals.openConfirmModal({
    title: 'Alıcıyı sil', centered: true,
    children: <Text size="sm"><b>{buyer.name}</b> alıcılardan silinsin mi? Kişi kaydı ve geçmiş aramalar silinmez.</Text>,
    labels: { confirm: 'Sil', cancel: 'Vazgeç' }, confirmProps: { color: 'red' },
    onConfirm: async () => {
      try {
        await api(`/api/buyers/${buyer.id}`, { method: 'DELETE' });
        toastOk('Alıcı silindi');
        onDeleted();
      } catch (e) { toastError(e); }
    },
  });

  const money = { thousandSeparator: '.', decimalSeparator: ',', suffix: ' ₺', min: 0, allowDecimal: false, allowNegative: false, hideControls: true };
  const area = { thousandSeparator: '.', decimalSeparator: ',', suffix: ' m²', min: 0, allowDecimal: false, allowNegative: false, hideControls: true };

  return (
    <Modal opened={opened} onClose={onClose} title={buyer ? 'Alıcıyı düzenle' : 'Yeni alıcı'} centered radius="lg" size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <TextInput label="Ad soyad" required maxLength={120} data-autofocus value={d.name} onChange={(e) => set({ name: e.currentTarget.value })} />
          <TextInput label="Telefon" type="tel" placeholder="05xx xxx xx xx" maxLength={30} value={d.phone} onChange={(e) => set({ phone: e.currentTarget.value })}
            description={buyer ? undefined : 'Kişilerde yoksa otomatik eklenir'} />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <div>
            <Text size="sm" fw={500} mb={4}>Ne arıyor?</Text>
            <SegmentedControl fullWidth value={d.deal} onChange={(v) => set({ deal: v as Deal })}
              data={Object.entries(DEAL_LABELS).map(([value, label]) => ({ value, label }))} />
          </div>
          <Select label="Kategori" allowDeselect={false} value={d.category} onChange={(v) => set({ category: v as Specialty })}
            data={Object.entries(SPECIALTY_LABELS).map(([value, label]) => ({ value, label }))} />
        </SimpleGrid>
        <TagsInput label="Semtler" placeholder={d.districts.length ? '' : 'Yazıp Enter\'a basın (boş = fark etmez)'} maxTags={10} maxLength={40}
          splitChars={[',']} clearable value={d.districts} onChange={(v) => set({ districts: v })} />
        {d.category === 'konut' && (
          <TagsInput label="Oda sayısı" placeholder={d.rooms.length ? '' : 'Seçin ya da yazın (boş = fark etmez)'} maxTags={10} maxLength={40}
            data={ROOM_HINTS} splitChars={[',']} clearable value={d.rooms} onChange={(v) => set({ rooms: v })} />
        )}
        <SimpleGrid cols={2}>
          <NumberInput label="Bütçe (en az)" {...money} value={d.price_min} onChange={(v) => set({ price_min: v })} />
          <NumberInput label="Bütçe (en çok)" {...money} value={d.price_max} onChange={(v) => set({ price_max: v })} />
          <NumberInput label="m² (en az)" {...area} value={d.area_min} onChange={(v) => set({ area_min: v })} />
          <NumberInput label="m² (en çok)" {...area} value={d.area_max} onChange={(v) => set({ area_max: v })} />
        </SimpleGrid>
        <Textarea label="Not" placeholder="Site içinde olsun, okula yakın…" autosize minRows={2} maxLength={1000} value={d.note} onChange={(e) => set({ note: e.currentTarget.value })} />
        <div>
          <DateTimePicker label="Sonraki takip" placeholder="Ne zaman tekrar arayacaksınız?" clearable valueFormat="DD.MM.YYYY HH:mm"
            value={d.follow} onChange={(v) => set({ follow: v })} />
          <Group gap={6} mt={6}>
            {FOLLOW_DAYS.map((n) => (
              <Button key={n} size="compact-sm" variant="light" onClick={() => set({ follow: toLocal(inDays(n)) })}>+{n} gün</Button>
            ))}
          </Group>
        </div>
        {isManager && (
          <Select label="Danışman" searchable allowDeselect={false} value={d.owner_id ? String(d.owner_id) : null}
            data={(users.data ?? []).map((u) => ({ value: String(u.id), label: u.name }))} onChange={(v) => set({ owner_id: v ? Number(v) : null })} />
        )}
        <Group justify="space-between">
          {buyer ? <Button variant="subtle" color="red" onClick={remove}>Sil</Button> : <span />}
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>Vazgeç</Button>
            <Button onClick={save} loading={saving} disabled={!d.name.trim()}>Kaydet</Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
