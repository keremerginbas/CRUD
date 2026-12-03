import { Anchor, Button, Divider, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { MANAGERS, useSession } from '../../session';
import { SPECIALTY_LABELS } from '../../specialties';
import type { Listing, User } from '../../types';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { ListingPhotos } from './ListingPhotos';
import { DEAL_LABELS, trDayOf, trDayToUtc } from './shared';

export type ListingDraft = Partial<Listing>;
const today = () => trDayOf(new Date().toISOString().slice(0, 19));

// Yeni ilan / ilan düzenleme penceresi (kaydetme mevcut /api/listings uçlarıyla yapılır)
// onPhotosChanged: fotoğraf eklenip silinince listedeki kapak da yenilensin diye
export function ListingForm({ initial, onClose, onSaved, onPhotosChanged }: {
  initial: ListingDraft | null; onClose: () => void; onSaved: () => void; onPhotosChanged?: () => void;
}) {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const users = useLoad(() => (isManager ? api<User[]>('/api/users') : Promise.resolve([] as User[])), [isManager]);
  const [draft, setDraft] = useState<ListingDraft>({});
  const [day, setDay] = useState('');
  const [saving, setSaving] = useState(false);
  const startDay = initial?.published_at ? trDayOf(initial.published_at) : '';
  useEffect(() => {
    if (!initial) return;
    setDraft(initial.id ? initial : { category: 'konut', deal: 'satilik', user_id: me?.id, ...initial });
    setDay(startDay);
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: ListingDraft) => setDraft((d) => ({ ...d, ...patch }));
  const text = (key: 'ref' | 'title' | 'district' | 'neighborhood' | 'rooms' | 'url') => ({
    value: draft[key] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.currentTarget.value }),
  });
  const save = async () => {
    if (!draft.ref?.trim() || !draft.title?.trim()) return toastError(new Error('İlan no ve başlık zorunlu'));
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        ref: draft.ref, title: draft.title, category: draft.category, deal: draft.deal, district: draft.district ?? '',
        neighborhood: draft.neighborhood ?? '', rooms: draft.rooms ?? '', area: draft.area ?? null, price: draft.price ?? null, url: draft.url ?? '',
      };
      if (isManager && draft.user_id) body.user_id = draft.user_id;
      // Yayın tarihi yalnızca değiştirildiyse gönderilir (boş bırakılırsa ilanın eklendiği gün sayılır)
      if (day !== startDay) body.published_at = day ? trDayToUtc(day) : null;
      await api(draft.id ? `/api/listings/${draft.id}` : '/api/listings', { method: draft.id ? 'PUT' : 'POST', body });
      toastOk(draft.id ? 'İlan güncellendi' : 'İlan eklendi');
      onSaved();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };

  return (
    <Modal opened={!!initial} onClose={onClose} title={initial?.id ? 'İlanı düzenle' : 'Yeni ilan'} centered radius="lg" size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, xs: 3 }}>
          <TextInput label="İlan no" required maxLength={40} {...text('ref')} />
          <Select label="Kategori" required allowDeselect={false} value={draft.category ?? 'konut'} onChange={(v) => set({ category: v as Listing['category'] })}
            data={Object.entries(SPECIALTY_LABELS).map(([value, label]) => ({ value, label }))} />
          <Select label="İşlem" required allowDeselect={false} value={draft.deal ?? 'satilik'} onChange={(v) => set({ deal: v as Listing['deal'] })}
            data={Object.entries(DEAL_LABELS).map(([value, label]) => ({ value, label }))} />
        </SimpleGrid>
        <TextInput label="Başlık" required maxLength={160} placeholder="Çankaya 3+1 daire" {...text('title')} />
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <TextInput label="Semt / ilçe" maxLength={60} {...text('district')} />
          <TextInput label="Mahalle" maxLength={60} {...text('neighborhood')} />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 2, xs: 3 }}>
          <TextInput label="Oda" placeholder="3+1" maxLength={12} {...text('rooms')} />
          <NumberInput label="m²" min={1} max={10000000} allowDecimal={false} radius="xl" value={draft.area ?? ''}
            onChange={(v) => set({ area: v === '' ? null : Number(v) })} />
          <NumberInput label={draft.deal === 'kiralik' ? 'Aylık kira' : 'Fiyat'} thousandSeparator="." decimalSeparator="," suffix=" ₺" min={0}
            allowDecimal={false} radius="xl" value={draft.price ?? ''} onChange={(v) => set({ price: v === '' ? null : Number(v) })} />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <TextInput type="date" label="Yayına çıkış tarihi" description="Boş bırakılırsa ilanın eklendiği gün sayılır" max={today()}
            value={day} onChange={(e) => setDay(e.currentTarget.value)} />
          {isManager && (
            <Select label="Danışman" searchable description="İlanla ilgilenen kişi" value={draft.user_id ? String(draft.user_id) : null}
              data={(users.data ?? []).map((u) => ({ value: String(u.id), label: u.name }))}
              onChange={(v) => set({ user_id: v ? Number(v) : draft.user_id })} />
          )}
        </SimpleGrid>
        <TextInput label="İlan bağlantısı" placeholder="https://" maxLength={500} {...text('url')} />
        {draft.url && /^https?:\/\//i.test(draft.url) && <Anchor href={draft.url} target="_blank" rel="noreferrer" size="sm">İlanı yeni sekmede aç</Anchor>}
        <Divider />
        {initial?.id
          ? <ListingPhotos key={initial.id} listingId={initial.id} onChanged={onPhotosChanged} />
          : (
            <div>
              <Text fw={600} size="sm">Fotoğraflar</Text>
              <Text size="sm" c="dimmed">Fotoğrafları ilanı kaydettikten sonra ekleyebilirsiniz</Text>
            </div>
          )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>{initial?.id ? 'Kapat' : 'Vazgeç'}</Button>
          <Button onClick={save} loading={saving}>Kaydet</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
