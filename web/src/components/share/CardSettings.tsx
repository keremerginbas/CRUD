import { Alert, Avatar, Button, CopyButton, FileButton, Group, Paper, SimpleGrid, Skeleton, Stack, Switch, Text, TextInput, Textarea } from '@mantine/core';
import { IconBrandWhatsapp, IconCopy, IconExternalLink, IconPhotoPlus, IconTrash } from '@tabler/icons-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../api';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { resizePhoto } from '../portfolio/resizePhoto';
import { publicUrl, whatsAppShare, type Card } from './shared';

const BIO_MAX = 400;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
// Yazarken adres kurallarına uydurur: küçük harf, Türkçe harfler sade, boşluk yerine tire
const tidySlug = (v: string) => v.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (c) => TR[c]).replace(/[^a-z0-9-]+/g, '-').replace(/-{2,}/g, '-').slice(0, 40);
const formOf = (c: Card) => ({ enabled: c.enabled, slug: c.slug || c.suggested_slug, title: c.title, bio: c.bio, whatsapp: c.whatsapp });

// Ayarlar sayfasındaki "Dijital kartvizit" bölümü
export function CardSettings() {
  const { data: card, error, setData } = useLoad(() => api<Card>('/api/me/card'), []);
  const [form, setForm] = useState<ReturnType<typeof formOf> | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  useEffect(() => { if (card) setForm((f) => f ?? formOf(card)); }, [card]);
  const set = <K extends keyof ReturnType<typeof formOf>>(key: K, value: ReturnType<typeof formOf>[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const next = await api<Card>('/api/me/card', { method: 'PUT', body: form });
      setData(next);
      setForm(formOf(next));
      toastOk(next.enabled ? 'Kartvizitiniz yayında' : 'Kartvizit ayarları kaydedildi');
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (file: File | null) => {
    if (!file) return;
    setPhotoBusy(true);
    try {
      // Kart fotoğrafı küçük gösterilir: küçültülmüş kopya yeterlidir
      const { thumb } = await resizePhoto(file);
      setData(await api<Card>('/api/me/card/photo', { method: 'POST', body: { image: thumb } }));
      toastOk('Fotoğraf yüklendi');
    } catch (err) {
      toastError(err);
    } finally {
      setPhotoBusy(false);
    }
  };
  const removePhoto = async () => {
    setPhotoBusy(true);
    try {
      setData(await api<Card>('/api/me/card/photo', { method: 'DELETE' }));
    } catch (err) {
      toastError(err);
    } finally {
      setPhotoBusy(false);
    }
  };

  const slugOk = !form || SLUG_RE.test(form.slug);
  const previewUrl = form ? publicUrl(`/k/${form.slug || '...'}`) : '';
  // Sunucunun bildirdiği adres kare koddakiyle aynıdır; yazıyla kare kod birbirini tutsun
  const liveUrl = card?.enabled && card.path ? card.url ?? publicUrl(card.path) : null;

  return (
    <Paper p="lg" radius="lg" className="card">
      <Text fw={600}>Dijital kartvizit</Text>
      <Text size="sm" c="dimmed" mb="md">
        Müşterilerinize gönderebileceğiniz, giriş gerektirmeyen tanıtım sayfanız. Sayfada adınız, şirket hattınız ve paylaştığınız ilanlar görünür;
        cep numaranız görünmez.
      </Text>
      {error && !card && <Alert color="red" variant="light" radius="md">{error}</Alert>}
      {!card && !error && <Skeleton height={160} radius="md" />}
      {card && form && (
        <form onSubmit={save}>
          <Stack gap="md">
            <Switch label="Kartvizitim yayında olsun" checked={form.enabled} onChange={(e) => set('enabled', e.currentTarget.checked)} />

            <Group gap="md" wrap="nowrap">
              <Avatar src={card.photo_url} size={72} radius={72} alt="Kart fotoğrafı">{card.name.slice(0, 1)}</Avatar>
              <Stack gap={6}>
                <Group gap="xs">
                  <FileButton onChange={uploadPhoto} accept="image/*">
                    {(props) => <Button {...props} variant="light" size="xs" loading={photoBusy} leftSection={<IconPhotoPlus size={15} />}>{card.photo_url ? 'Fotoğrafı değiştir' : 'Fotoğraf yükle'}</Button>}
                  </FileButton>
                  {card.photo_url && <Button variant="subtle" color="red" size="xs" disabled={photoBusy} leftSection={<IconTrash size={15} />} onClick={removePhoto}>Kaldır</Button>}
                </Group>
                <Text size="xs" c="dimmed">Yüzünüzün net göründüğü bir fotoğraf seçin.</Text>
              </Stack>
            </Group>

            <TextInput label="Kart adresi" description={previewUrl} value={form.slug} maxLength={40} required={form.enabled}
              error={slugOk ? undefined : '3-40 karakter; yalnızca küçük harf, rakam ve tire. Tire başta ya da sonda olamaz.'}
              onChange={(e) => set('slug', tidySlug(e.currentTarget.value))} />
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput label="Unvan" placeholder={card.default_title} value={form.title} maxLength={80} onChange={(e) => set('title', e.currentTarget.value)} />
              <TextInput label="WhatsApp numarası" description="İsteğe bağlı. Yazarsanız kartta ve ilan sayfalarında WhatsApp düğmesi çıkar." placeholder="05XX XXX XX XX"
                leftSection={<IconBrandWhatsapp size={16} />} inputMode="tel" value={form.whatsapp} onChange={(e) => set('whatsapp', e.currentTarget.value)} />
            </SimpleGrid>
            <Textarea label="Kısa tanıtım" description={`${form.bio.length} / ${BIO_MAX}`} autosize minRows={3} maxRows={8} maxLength={BIO_MAX}
              placeholder="Kendinizi ve çalıştığınız bölgeleri birkaç cümleyle anlatın." value={form.bio} onChange={(e) => set('bio', e.currentTarget.value)} />
            <Text size="sm" c="dimmed">
              Kartta görünen telefon: <b>{card.line ?? 'Size atanmış bir şirket hattı yok'}</b>
            </Text>

            {liveUrl && card.qr_svg && (
              <Paper p="md" radius="md" withBorder>
                <Group gap="md" align="center">
                  <img src={`data:image/svg+xml;utf8,${encodeURIComponent(card.qr_svg)}`} alt="Kartvizit kare kodu" width={132} height={132}
                    style={{ borderRadius: 8, background: '#fff', display: 'block' }} />
                  <Stack gap="xs" style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <Text size="sm" fw={500} style={{ overflowWrap: 'anywhere' }}>{liveUrl}</Text>
                    <Text size="xs" c="dimmed">Kare kodu telefonun kamerasıyla okutan kişi kartınızı açar.</Text>
                    <Group gap="xs">
                      <CopyButton value={liveUrl}>
                        {({ copied, copy }) => <Button size="xs" variant="light" leftSection={<IconCopy size={15} />} onClick={copy}>{copied ? 'Kopyalandı' : 'Adresi kopyala'}</Button>}
                      </CopyButton>
                      <Button size="xs" variant="light" component="a" href={liveUrl} target="_blank" rel="noreferrer" leftSection={<IconExternalLink size={15} />}>Kartı aç</Button>
                      <Button size="xs" variant="light" color="green" component="a" href={whatsAppShare(liveUrl)} target="_blank" rel="noreferrer"
                        leftSection={<IconBrandWhatsapp size={15} />}>WhatsApp ile gönder</Button>
                    </Group>
                  </Stack>
                </Group>
              </Paper>
            )}

            <Group justify="flex-end">
              <Button type="submit" loading={saving} disabled={!slugOk}>Kartviziti kaydet</Button>
            </Group>
          </Stack>
        </form>
      )}
    </Paper>
  );
}
