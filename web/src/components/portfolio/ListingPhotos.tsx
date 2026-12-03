import { Badge, Button, Group, Progress, Skeleton, Stack, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconPhoto, IconPhotoPlus, IconStar, IconTrash } from '@tabler/icons-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { api } from '../../api';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { resizePhoto } from './resizePhoto';
import { PHOTO_LIMIT, type ListingPhoto } from './shared';

const BOX: CSSProperties = {
  flex: 'none', overflow: 'hidden', display: 'grid', placeItems: 'center', position: 'relative',
  background: 'var(--mantine-color-dark-6)', border: '1px solid var(--mantine-color-dark-4)', color: 'var(--mantine-color-dark-2)',
};

// İlan kartındaki kapak görseli: sabit ölçülü kutu; fotoğraf yoksa ya da açılamazsa sade bir simge
export function Cover({ url, count = 0, size = 60 }: { url: string | null | undefined; count?: number; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);
  const show = !!url && !failed;
  return (
    <div style={{ ...BOX, width: size, height: size, borderRadius: 12 }} aria-hidden={!show || undefined}>
      {show
        ? <img src={url} alt="İlan kapak fotoğrafı" loading="lazy" decoding="async" onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        : <IconPhoto size={22} stroke={1.5} />}
      {show && count > 1 && (
        <span style={{ position: 'absolute', right: 3, bottom: 3, padding: '0 5px', borderRadius: 8, fontSize: 10, lineHeight: '16px', fontWeight: 600,
          color: '#fff', background: 'rgba(0, 0, 0, 0.65)' }}>{count}</span>
      )}
    </div>
  );
}

// Düzenleme penceresindeki "Fotoğraflar" bölümü: ekleme, kapak seçme, silme
export function ListingPhotos({ listingId, onChanged }: { listingId: number; onChanged?: () => void }) {
  const path = `/api/listings/${listingId}/photos`;
  const { data, error, setData } = useLoad(() => api<ListingPhoto[]>(path), [listingId]);
  const input = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const photos = data ?? [];
  const left = PHOTO_LIMIT - photos.length;
  const locked = !!upload || busyId !== null;
  const changed = (list: ListingPhoto[]) => { setData(list); onChanged?.(); };

  // Seçilen dosyalar sırayla küçültülüp tek tek gönderilir; biri hata verirse diğerleri devam eder
  const add = async (picked: File[]) => {
    if (!picked.length) return;
    const errors: string[] = [];
    const files = picked.slice(0, Math.max(0, left));
    if (picked.length > files.length) {
      errors.push(left > 0
        ? `Bir ilana en çok ${PHOTO_LIMIT} fotoğraf eklenebilir; ilk ${files.length} fotoğraf alındı, ${picked.length - files.length} tanesi eklenmedi.`
        : `Bir ilana en çok ${PHOTO_LIMIT} fotoğraf eklenebilir. Yenisini eklemek için önce birini silin.`);
    }
    let list = photos;
    let added = 0;
    setProblems([]);
    setUpload({ done: 0, total: files.length });
    for (const [i, file] of files.entries()) {
      try {
        const body = await resizePhoto(file);
        const photo = await api<ListingPhoto>(path, { method: 'POST', body });
        list = [...list, photo];
        added += 1;
        setData(list);
      } catch (e) {
        errors.push(`${file.name.slice(0, 40)}: ${(e as Error).message}`);
      }
      setUpload({ done: i + 1, total: files.length });
    }
    setUpload(null);
    setProblems(errors);
    if (added) { toastOk(added === 1 ? 'Fotoğraf eklendi' : `${added} fotoğraf eklendi`); onChanged?.(); }
  };

  const makeCover = async (photo: ListingPhoto) => {
    setBusyId(photo.id);
    try {
      const ids = [photo.id, ...photos.filter((p) => p.id !== photo.id).map((p) => p.id)];
      changed(await api<ListingPhoto[]>(`${path}/order`, { method: 'PUT', body: { ids } }));
      toastOk('Kapak fotoğrafı değişti');
    } catch (e) { toastError(e); } finally { setBusyId(null); }
  };

  const remove = (photo: ListingPhoto) => modals.openConfirmModal({
    title: 'Fotoğrafı sil', centered: true,
    children: <Text size="sm">Bu fotoğraf ilandan silinsin mi? Bu işlem geri alınamaz.</Text>,
    labels: { confirm: 'Sil', cancel: 'Vazgeç' }, confirmProps: { color: 'red' },
    onConfirm: async () => {
      setBusyId(photo.id);
      try {
        changed(await api<ListingPhoto[]>(`${path}/${photo.id}`, { method: 'DELETE' }));
        toastOk('Fotoğraf silindi');
      } catch (e) { toastError(e); } finally { setBusyId(null); }
    },
  });

  return (
    <Stack gap="xs">
      <Group justify="space-between" gap="xs">
        <Group gap={8}>
          <Text fw={600} size="sm">Fotoğraflar</Text>
          <Badge size="sm" variant="light" color={left <= 0 ? 'orange' : 'gray'}>{photos.length}/{PHOTO_LIMIT}</Badge>
        </Group>
        <Button size="compact-sm" variant="light" leftSection={<IconPhotoPlus size={15} />} disabled={!data || left <= 0 || busyId !== null}
          loading={!!upload} onClick={() => input.current?.click()}>Fotoğraf ekle</Button>
        <input ref={input} type="file" accept="image/*" multiple hidden aria-label="Fotoğraf seç"
          onChange={(e) => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; add(files); }} />
      </Group>

      {upload && (
        <div role="status" aria-live="polite">
          <Text size="xs" c="dimmed" mb={4}>Yükleniyor: {Math.min(upload.done + 1, upload.total)}/{upload.total}</Text>
          <Progress value={(upload.done / upload.total) * 100} size="sm" radius="xl" animated aria-label="Yükleme durumu" />
        </div>
      )}
      {problems.map((p) => <Text key={p} size="xs" c="red.4" role="alert" style={{ overflowWrap: 'anywhere' }}>{p}</Text>)}
      {error && <Text size="sm" c="red.5">{error}</Text>}
      {!data && !error && <Skeleton h={90} radius="md" />}
      {data && !photos.length && !upload && <Text size="sm" c="dimmed">Henüz fotoğraf yok. İlk eklediğiniz fotoğraf kapak olur.</Text>}

      {photos.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gap: 8 }}>
          {photos.map((p, i) => (
            <div key={p.id} style={{ minWidth: 0, opacity: busyId === p.id ? 0.5 : 1 }}>
              <div style={{ ...BOX, width: '100%', aspectRatio: '4 / 3', borderRadius: 10 }}>
                <img src={p.thumb_url} alt={`Fotoğraf ${i + 1}`} loading="lazy" decoding="async"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                {i === 0 && <Badge size="xs" color="xre" style={{ position: 'absolute', left: 4, top: 4 }}>Kapak</Badge>}
              </div>
              <Group gap={0} justify="space-between" wrap="nowrap" mt={2}>
                {i === 0
                  ? <span />
                  : <Button size="compact-xs" variant="subtle" color="gray" px={4} leftSection={<IconStar size={12} />} disabled={locked}
                    onClick={() => makeCover(p)}>Kapak yap</Button>}
                <Button size="compact-xs" variant="subtle" color="red" px={4} leftSection={<IconTrash size={12} />} disabled={locked}
                  aria-label={`Fotoğraf ${i + 1}: sil`} onClick={() => remove(p)}>Sil</Button>
              </Group>
            </div>
          ))}
        </div>
      )}
    </Stack>
  );
}
