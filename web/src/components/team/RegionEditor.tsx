import { Autocomplete, Badge, Button, CloseButton, Group, Modal, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconMapPin, IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { api } from '../../api';
import type { Region, User } from '../../types';
import { useLoad } from '../../useLoad';
import { regionLabel, type MarketPlace } from '../market/shared';
import { toastError, toastOk } from '../maskedCall';

export const MAX_REGIONS = 20;
const lower = (s: string) => s.trim().toLocaleLowerCase('tr-TR');
const sameRegion = (a: Region, b: Region) => lower(a.district) === lower(b.district) && lower(a.neighborhood ?? '') === lower(b.neighborhood ?? '')
  && lower(a.city ?? '') === lower(b.city ?? '');
const districtText = (p: { city: string | null; district: string }) => (p.city ? `${p.district}, ${p.city}` : p.district);

// Listeye bölge ekler (aynısı varsa ya da sınır dolduysa eklemez)
export const withRegion = (list: Region[], r: Region | null) => (!r || list.length >= MAX_REGIONS || list.some((x) => sameRegion(x, r)) ? list : [...list, r]);

// Bölge rozeti: "Çankaya · Çukurambar". onRemove verilirse çarpı ile kaldırılır.
export function RegionBadge({ region, onRemove, disabled }: { region: Region; onRemove?: () => void; disabled?: boolean }) {
  const label = regionLabel(region);
  return (
    <Badge
      size="md" variant="light" color="xre" style={{ textTransform: 'none', maxWidth: '100%' }} title={region.city ? `${label} (${region.city})` : label}
      pr={onRemove ? 2 : undefined} leftSection={<IconMapPin size={12} />}
      rightSection={onRemove && <CloseButton size="xs" variant="transparent" c="inherit" disabled={disabled} onClick={onRemove} aria-label={`${label} bölgesini kaldır`} />}
    >
      {label}
    </Badge>
  );
}

// Uzmanlık bölgesi düzenleyici: ilçe (+ isteğe bağlı mahalle/semt) yazılır, "Ekle" ile listeye girer.
// Öneriler pazar ilanlarındaki yer adlarından gelir; listede olmayan bir semt adı da yazılabilir.
// onDraft: kutulara yazılıp henüz "Ekle"ye basılmamış bölgeyi bildirir (kaydederken unutulmasın diye)
export function RegionEditor({ value, onChange, onDraft }: { value: Region[]; onChange: (next: Region[]) => void; onDraft?: (draft: Region | null) => void }) {
  const [district, setDistrict] = useState('');
  const [hood, setHood] = useState('');
  const districts = useLoad(() => api<{ places: MarketPlace[] }>('/api/market/places').catch(() => ({ places: [] })), []);
  const districtOptions = useMemo(() => [...new Set((districts.data?.places ?? []).map(districtText))], [districts.data]);
  // Yazılan ilçe: önerilerden biriyse ili de bilinir; değilse "İlçe, İl" ya da yalnızca "İlçe" olarak okunur
  const picked = useMemo(() => {
    const text = district.trim().replace(/\s+/g, ' ');
    if (!text) return null;
    const known = (districts.data?.places ?? []).find((p) => lower(districtText(p)) === lower(text) || (lower(p.district) === lower(text)
      && (districts.data?.places ?? []).filter((x) => lower(x.district) === lower(text)).length === 1));
    if (known) return { city: known.city, district: known.district };
    const [d, c] = text.split(',').map((x) => x.trim());
    return d ? { city: c || null, district: d } : null;
  }, [district, districts.data]);

  const [hoods, setHoods] = useState<string[]>([]);
  const pickedDistrict = picked?.district ?? '';
  useEffect(() => {
    setHoods([]);
    if (pickedDistrict.length < 2) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      api<{ places: MarketPlace[] }>(`/api/market/places?${new URLSearchParams({ district: pickedDistrict })}`)
        .then((r) => { if (live) setHoods([...new Set(r.places.map((p) => p.neighborhood ?? '').filter(Boolean))]); })
        .catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [pickedDistrict]);

  const full = value.length >= MAX_REGIONS;
  const draft = useMemo<Region | null>(() => (picked ? { ...picked, neighborhood: hood.trim().replace(/\s+/g, ' ') || null } : null), [picked, hood]);
  useEffect(() => { onDraft?.(draft); }, [draft, onDraft]);
  const add = () => {
    if (!draft || full) return;
    onChange(withRegion(value, draft));
    setHood('');
    setDistrict('');
  };
  // Enter bölgeyi ekler; ama öneri listesinde bir satır seçiliyken Enter o öneriyi seçmek içindir (yarım yazılan metin eklenmez)
  const onEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    const activeId = e.currentTarget.getAttribute('aria-activedescendant');
    if (activeId && document.getElementById(activeId)?.hasAttribute('data-combobox-selected')) return;
    e.preventDefault();
    add();
  };

  return (
    <Stack gap="xs">
      {value.length > 0
        ? <Group gap={6}>{value.map((r, i) => <RegionBadge key={`${r.city}|${r.district}|${r.neighborhood}`} region={r} onRemove={() => onChange(value.filter((_, j) => j !== i))} />)}</Group>
        : <Text size="sm" c="dimmed">Henüz bölge eklenmedi.</Text>}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <Autocomplete label="İlçe" placeholder="ör. Çankaya" value={district} onChange={setDistrict} data={districtOptions} limit={30} maxLength={160}
          onKeyDown={onEnter} disabled={full} />
        <Autocomplete label="Mahalle / semt" placeholder="Boş = ilçenin tamamı" value={hood} onChange={setHood} data={hoods} limit={30} maxLength={80}
          onKeyDown={onEnter} disabled={full} />
      </SimpleGrid>
      <Group justify="space-between" gap="xs" align="center">
        <Text size="xs" c="dimmed" style={{ flex: 1, minWidth: 200 }}>
          {full ? `Bir kişiye en çok ${MAX_REGIONS} bölge atanabilir.` : 'Mahalle yazmazsanız ilçenin bütün ilanları görünür. Çukurambar gibi semt adlarını da yazabilirsiniz.'}
        </Text>
        <Button variant="light" leftSection={<IconPlus size={16} />} onClick={add} disabled={!picked || full}>Bölgeyi ekle</Button>
      </Group>
    </Stack>
  );
}

// Ekip kartından açılan pencere: kişinin bölgelerini düzenler ve kaydeder
export function RegionsModal({ user, onClose, onSaved }: { user: User | null; onClose: () => void; onSaved: (u: User) => void }) {
  const [regions, setRegions] = useState<Region[]>([]);
  const [draft, setDraft] = useState<Region | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (user) { setRegions(user.regions ?? []); setDraft(null); } }, [user]);
  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const all = withRegion(regions, draft);
      onSaved(await saveRegions(user, all));
      toastOk(all.length ? `${user.name} için bölgeler kaydedildi` : `${user.name} için bölge kalmadı`);
      onClose();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };
  return (
    <Modal opened={!!user} onClose={onClose} title={user ? `${user.name} · Uzmanlık bölgesi` : ''} centered radius="lg">
      <Stack>
        <Text size="sm" c="dimmed">Danışman Pazar sayfasında yalnızca burada yazan bölgelerin ilanlarını görür. Yöneticiler her ilanı görür.</Text>
        {user && <RegionEditor key={user.id} value={regions} onChange={setRegions} onDraft={setDraft} />}
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>Vazgeç</Button>
          <Button onClick={save} loading={saving}>Kaydet</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export const saveRegions = (user: User, regions: Region[]) => api<User>(`/api/users/${user.id}/regions`, { method: 'PUT', body: { regions } });
