import { ActionIcon, Alert, Badge, Button, Checkbox, Group, Modal, Paper, Select, Skeleton, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { IconBrandWhatsapp, IconCopy, IconExternalLink, IconEye, IconLink, IconShare, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../../api';
import { formatDate } from '../../format';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { copyText, publicUrl, whatsAppShare, type ShareLink } from './shared';

const EXPIRY = [
  { value: '', label: 'Süresiz' },
  { value: '7', label: '7 gün' },
  { value: '30', label: '30 gün' },
  { value: '90', label: '90 gün' },
];

// İlan kartındaki "Paylaş" düğmesi: alıcıya gönderilecek, giriş gerektirmeyen ilan sayfası bağlantısı
export function ShareButton({ listingId, title }: { listingId: number; title: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <>
      <Tooltip label="Paylaş">
        <ActionIcon variant="subtle" color="gray" aria-label={`${title} ilanını paylaş`} onClick={() => setOpened(true)}>
          <IconShare size={18} />
        </ActionIcon>
      </Tooltip>
      <Modal opened={opened} onClose={() => setOpened(false)} title="İlanı paylaş" centered radius="lg" size="lg">
        {opened && <ShareLinks listingId={listingId} title={title} />}
      </Modal>
    </>
  );
}

function ShareLinks({ listingId, title }: { listingId: number; title: string }) {
  const path = `/api/listings/${listingId}/shares`;
  const { data, error, loading, setData, reload } = useLoad(() => api<ShareLink[]>(path), [listingId]);
  const [note, setNote] = useState('');
  const [days, setDays] = useState('');
  const [showPrice, setShowPrice] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const links = data ?? [];

  const copy = async (link: ShareLink) => {
    if (await copyText(publicUrl(link.path))) toastOk('Bağlantı kopyalandı');
    else toastError(new Error('Bağlantı kopyalanamadı. Bağlantıyı açıp adres çubuğundan kopyalayabilirsiniz.'));
  };

  const create = async () => {
    setCreating(true);
    try {
      const link = await api<ShareLink>(path, { method: 'POST', body: { note: note.trim() || undefined, expires_days: days ? Number(days) : undefined, show_price: showPrice } });
      // Güncel listeye eklenir: aynı anda süren başka bir işlem (kaldırma) bu ekranı ezmesin
      setData((cur) => [link, ...(cur ?? []).filter((l) => l.id !== link.id)]);
      setNote('');
      if (await copyText(publicUrl(link.path))) toastOk('Bağlantı hazır ve kopyalandı');
      else toastOk('Bağlantı hazır');
    } catch (e) {
      toastError(e);
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (link: ShareLink) => {
    if (!window.confirm('Bu bağlantı kaldırılsın mı? Gönderdiğiniz kişiler sayfayı artık açamaz.')) return;
    setBusyId(link.id);
    try {
      await api(`/api/shares/${link.id}`, { method: 'DELETE' });
      setData((cur) => (cur ?? []).filter((l) => l.id !== link.id));
      toastOk('Bağlantı kaldırıldı');
    } catch (e) {
      toastError(e);
      reload();
    } finally {
      setBusyId(null);
    }
  };

  if (error && !data) return <Alert color="red" variant="light" radius="md">{error}</Alert>;

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        <b>{title}</b> için bir bağlantı oluşturun ve alıcıya gönderin. Sayfa giriş yapmadan açılır; ilanın fotoğrafları, bilgileri ve sizin
        şirket hattınız görünür. Cep numaranız ve mal sahibi bilgileri görünmez.
      </Text>

      <Paper p="md" radius="md" withBorder>
        <Stack gap="sm">
          <TextInput label="Kime gönderiyorsunuz?" description="Yalnızca siz görürsünüz; sayfada yer almaz." placeholder="Örn. Ahmet Bey"
            value={note} maxLength={200} onChange={(e) => setNote(e.currentTarget.value)} />
          <Group align="flex-end" gap="md">
            <Select label="Geçerlilik süresi" data={EXPIRY} value={days} onChange={(v) => setDays(v ?? '')} allowDeselect={false} w={150} />
            <Checkbox label="Fiyatı göster" checked={showPrice} onChange={(e) => setShowPrice(e.currentTarget.checked)} mb={8} />
          </Group>
          <Group justify="flex-end">
            <Button leftSection={<IconLink size={16} />} loading={creating} onClick={create}>Bağlantı oluştur</Button>
          </Group>
        </Stack>
      </Paper>

      <Text fw={600} size="sm">Açık bağlantılar</Text>
      {loading && !data && <Skeleton height={64} radius="md" />}
      {data && links.length === 0 && <Text size="sm" c="dimmed">Bu ilan için henüz bağlantı oluşturulmadı.</Text>}
      {links.map((link) => {
        const url = publicUrl(link.path);
        return (
          <Paper key={link.id} p="sm" radius="md" withBorder>
            <Group justify="space-between" gap="xs" wrap="nowrap" align="flex-start">
              <div style={{ minWidth: 0 }}>
                <Text size="sm" fw={500} truncate>{link.note || 'Notsuz bağlantı'}</Text>
                <Text size="xs" c="dimmed" truncate>{url}</Text>
                <Group gap={6} mt={6}>
                  <Badge size="sm" variant="light" color="gray" tt="none" leftSection={<IconEye size={12} />}>{link.views} görüntüleme</Badge>
                  {link.last_view_at && <Badge size="sm" variant="light" color="gray" tt="none">Son açılış: {formatDate(link.last_view_at)}</Badge>}
                  {!link.show_price && <Badge size="sm" variant="light" color="gray" tt="none">Fiyat gizli</Badge>}
                  {link.expired
                    ? <Badge size="sm" variant="light" color="red" tt="none">Süresi doldu</Badge>
                    : link.expires_at && <Badge size="sm" variant="light" color="yellow" tt="none">Bitiş: {formatDate(link.expires_at)}</Badge>}
                </Group>
                <Text size="xs" c="dimmed" mt={4}>{formatDate(link.created_at)}{link.user_name ? ` · ${link.user_name}` : ''}</Text>
              </div>
              <Group gap={2} wrap="nowrap">
                {!link.expired && (
                  <>
                    <Tooltip label="Kopyala"><ActionIcon variant="subtle" color="gray" aria-label="Bağlantıyı kopyala" onClick={() => copy(link)}><IconCopy size={18} /></ActionIcon></Tooltip>
                    <Tooltip label="WhatsApp ile gönder">
                      <ActionIcon component="a" href={whatsAppShare(`${title}\n${url}`)} target="_blank" rel="noreferrer" variant="subtle" color="green" aria-label="WhatsApp ile gönder">
                        <IconBrandWhatsapp size={18} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Sayfayı aç">
                      <ActionIcon component="a" href={`${link.path}?k=1`} target="_blank" rel="noreferrer" variant="subtle" color="gray" aria-label="Sayfayı aç"><IconExternalLink size={18} /></ActionIcon>
                    </Tooltip>
                  </>
                )}
                <Tooltip label="Kaldır">
                  <ActionIcon variant="subtle" color="red" aria-label="Bağlantıyı kaldır" loading={busyId === link.id} onClick={() => revoke(link)}><IconTrash size={18} /></ActionIcon>
                </Tooltip>
              </Group>
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}
