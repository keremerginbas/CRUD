import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { Region, User } from '../../types';
import { toastError, toastOk } from '../maskedCall';
import { RegionBadge, RegionPicker, regionKey, withRegions } from './RegionPicker';

export const MAX_REGIONS = 20;
export { RegionBadge, regionKey };
// Listeye bölgeleri ekler (aynısı varsa ya da sınır dolduysa eklemez)
export const withRegion = (list: Region[], extra: Region[]) => withRegions(list, extra, MAX_REGIONS);

// Uzmanlık bölgesi düzenleyici (Ekip sayfası): il → ilçe → mahalle / semt listeden seçilir; listede olmayan bir semt adı elle de yazılabilir.
// onDraft: seçilip henüz "Bölgeyi ekle"ye basılmamış bölgeleri bildirir (kaydederken unutulmasın diye)
export function RegionEditor({ value, onChange, onDraft }: { value: Region[]; onChange: (next: Region[]) => void; onDraft?: (draft: Region[]) => void }) {
  return <RegionPicker value={value} onChange={onChange} onPending={onDraft} max={MAX_REGIONS} allowCustom />;
}

// Ekip kartından açılan pencere: kişinin bölgelerini düzenler ve kaydeder
export function RegionsModal({ user, onClose, onSaved }: { user: User | null; onClose: () => void; onSaved: (u: User) => void }) {
  const [regions, setRegions] = useState<Region[]>([]);
  const [draft, setDraft] = useState<Region[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (user) { setRegions(user.regions ?? []); setDraft([]); } }, [user]);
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
        <Text size="sm" c="dimmed">Danışman Pazar sayfasında yalnızca buradaki bölgelerin ilanlarını görür. Yöneticiler her ilanı görür.</Text>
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
