import { Anchor, Button, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { MANAGERS, useSession } from '../../session';
import { SPECIALTY_LABELS } from '../../specialties';
import type { Listing, User } from '../../types';
import { useLoad } from '../../useLoad';
import { toastError, toastOk } from '../maskedCall';
import { ListingPhotos } from './ListingPhotos';
import { Choice, Collapsible, RoomsPicker, Section } from './form/parts';
import { EXTRA_FIELDS, FIELD_ORDER, fieldId, fieldOfServerError, normalizeUrl, validate, type Errors, type Field } from './form/validate';
import { DEAL_LABELS, compactPrice, shortDay, trDayOf, trDayToUtc } from './shared';

export type ListingDraft = Partial<Listing>;
const today = () => trDayOf(new Date().toISOString().slice(0, 19));
const FORM_ID = 'ilan-formu';
const CATEGORIES = Object.entries(SPECIALTY_LABELS).map(([value, label]) => ({ value: value as Listing['category'], label }));
const DEALS = Object.entries(DEAL_LABELS).map(([value, label]) => ({ value: value as NonNullable<Listing['deal']>, label }));
const num = (v: string | number) => (v === '' ? null : Number(v));

// Yeni ilan / ilan düzenleme penceresi (kaydetme mevcut /api/listings uçlarıyla yapılır)
// onPhotosChanged: fotoğraf eklenip silinince listedeki kapak da yenilensin diye
export function ListingForm({ initial, onClose, onSaved, onPhotosChanged }: {
  initial: ListingDraft | null; onClose: () => void; onSaved: () => void; onPhotosChanged?: () => void;
}) {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const isPhone = useMediaQuery('(max-width: 36em)');
  const users = useLoad(() => (isManager ? api<User[]>('/api/users') : Promise.resolve([] as User[])), [isManager]);
  const [draft, setDraft] = useState<ListingDraft>({});
  const [day, setDay] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [extraOpen, setExtraOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const editing = !!initial?.id;
  const startDay = initial?.published_at ? trDayOf(initial.published_at) : '';
  useEffect(() => {
    if (!initial) return;
    setDraft(initial.id ? initial : { category: 'konut', deal: 'satilik', user_id: me?.id, ...initial });
    setDay(startDay);
    setErrors({});
    // Az kullanılan alanlardan biri doluysa bölüm açık gelir (düzenlemede ilan no ve danışman hep dolu olduğundan sayılmaz)
    setExtraOpen(!!startDay || !!initial.url || (!initial.id && !!initial.ref));
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: ListingDraft, ...touched: Field[]) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (touched.some((f) => errors[f])) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([f]) => !touched.includes(f as Field))));
  };
  const text = (key: 'ref' | 'title' | 'district' | 'neighborhood' | 'url') => ({
    id: fieldId(key), error: errors[key], value: draft[key] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.currentTarget.value }, key),
  });
  // İlk hatalı alana gider; alan kapalı bölümdeyse önce bölüm açılır
  const showErrors = (found: Errors) => {
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (!first) return;
    if (EXTRA_FIELDS.some((f) => found[f])) setExtraOpen(true);
    setTimeout(() => document.getElementById(fieldId(first))?.focus(), 0);
  };

  const category = draft.category ?? 'konut';
  const deal = draft.deal ?? 'satilik';
  // Oda sayısı konut içindir; başka kategorideki ilanda zaten yazılıysa o da görünür ki sessizce silinmesin
  const showRooms = category === 'konut' || (!!initial?.rooms && initial.category === category);
  const perM2 = draft.price && draft.area ? Math.round(draft.price / draft.area) : null;
  // Büyük tutarlarda sıfır saymamak için kısa yazım ("8,5 Mn ₺"), m² varsa birim fiyat
  const priceHint = [draft.price && draft.price >= 1e6 && compactPrice(draft.price), perM2 && `${perM2.toLocaleString('tr-TR')} ₺/m²${deal === 'kiralik' ? ' / ay' : ''}`]
    .filter(Boolean).join(' · ') || (deal === 'kiralik' ? 'Aylık kira bedeli' : 'm² girildiğinde ₺/m² burada görünür');
  const owner = (users.data ?? []).find((u) => u.id === draft.user_id)?.name ?? (editing ? draft.user_name : null);
  const extraSummary = [draft.ref?.trim() && `İlan no ${draft.ref.trim()}`, isManager && owner, day && shortDay(day), draft.url?.trim() && 'Bağlantı var']
    .filter(Boolean).join(' · ') || 'İlan no, yayın tarihi, ilan bağlantısı';

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (saving) return;
    const found = validate(draft, day, today(), { editing, dayChanged: day !== startDay });
    if (Object.keys(found).length) return showErrors(found);
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        ref: draft.ref?.trim() ?? '', title: draft.title, category, deal, district: draft.district ?? '',
        neighborhood: draft.neighborhood ?? '', rooms: showRooms ? draft.rooms ?? '' : '', area: draft.area ?? null, price: draft.price ?? null,
        url: normalizeUrl(draft.url),
      };
      if (isManager && draft.user_id) body.user_id = draft.user_id;
      // Yayın tarihi yalnızca değiştirildiyse gönderilir (boş bırakılırsa ilanın eklendiği gün sayılır)
      if (day !== startDay) body.published_at = day ? trDayToUtc(day) : null;
      await api(draft.id ? `/api/listings/${draft.id}` : '/api/listings', { method: draft.id ? 'PUT' : 'POST', body });
      toastOk(draft.id ? 'İlan güncellendi' : 'İlan eklendi');
      onSaved();
    } catch (err) {
      toastError(err);
      const field = fieldOfServerError((err as Error).message ?? '');
      if (field) showErrors({ [field]: (err as Error).message });
    } finally { setSaving(false); }
  };

  return (
    <Modal opened={!!initial} onClose={onClose} title={editing ? 'İlanı düzenle' : 'Yeni ilan'} centered radius={isPhone ? 0 : 'lg'} size={600}
      fullScreen={isPhone} styles={{ title: { fontWeight: 600, fontSize: 'var(--mantine-font-size-lg)' }, body: { overflowX: 'clip' },
        // Klavyeyle gezilirken odaklanan alan sabit başlığın ya da alttaki eylem çubuğunun arkasında kalmasın
        content: { scrollPaddingTop: 76, scrollPaddingBottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' } }}>
      <Stack gap="md">
        <form id={FORM_ID} onSubmit={save} noValidate>
          <Stack gap="md">
            <Section title="Temel bilgiler">
              <TextInput label="Başlık" withAsterisk size="lg" maxLength={160} placeholder="Örn. Çukurambar'da 3+1 daire" data-autofocus={!editing || undefined}
                styles={{ label: { fontSize: 'var(--mantine-font-size-sm)' }, input: { fontWeight: 600 } }} {...text('title')} />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
                <Choice label="Kategori" value={category} onChange={(v) => set({ category: v })} data={CATEGORIES} />
                <Choice label="İşlem" value={deal} onChange={(v) => set({ deal: v })} data={DEALS} />
              </SimpleGrid>
              <NumberInput id={fieldId('price')} label={deal === 'kiralik' ? 'Aylık kira' : 'Fiyat'} size="lg" radius="xl" hideControls inputMode="numeric"
                thousandSeparator="." decimalSeparator="," suffix={deal === 'kiralik' ? ' ₺ / ay' : ' ₺'} min={0} max={999999999999} allowDecimal={false} allowNegative={false}
                placeholder={deal === 'kiralik' ? '0 ₺ / ay' : '0 ₺'} description={priceHint} inputWrapperOrder={['label', 'input', 'description', 'error']}
                styles={{ label: { fontSize: 'var(--mantine-font-size-sm)' }, input: { fontWeight: 600 } }}
                error={errors.price} value={draft.price ?? ''} onChange={(v) => set({ price: num(v) }, 'price')} />
            </Section>

            <Section title="Konum">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
                <TextInput label="Semt / ilçe" placeholder="Örn. Çankaya" maxLength={60} {...text('district')} />
                <TextInput label="Mahalle" placeholder="Örn. Çukurambar" maxLength={60} {...text('neighborhood')} />
              </SimpleGrid>
            </Section>

            <Section title="Özellikler">
              <NumberInput id={fieldId('area')} label="Büyüklük (m²)" radius="xl" hideControls inputMode="numeric" suffix=" m²" placeholder="Örn. 120 m²"
                thousandSeparator="." decimalSeparator="," min={1} max={10000000} allowDecimal={false} allowNegative={false} style={{ maxWidth: 240 }}
                error={errors.area} value={draft.area ?? ''} onChange={(v) => set({ area: num(v) }, 'area')} />
              {showRooms && <RoomsPicker inputId={fieldId('rooms')} value={draft.rooms ?? ''} onChange={(v) => set({ rooms: v }, 'rooms')} />}
            </Section>

            <Collapsible title="Diğer bilgiler" summary={extraSummary} open={extraOpen} onToggle={() => setExtraOpen((o) => !o)}>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
                <TextInput label="İlan no" maxLength={40} withAsterisk={editing} placeholder={editing ? undefined : 'Örn. 1234567890'}
                  description={editing ? 'Sahibinden vb. sitedeki ilan numarası' : 'Boş bırakırsanız panel kendisi bir numara verir (XRE-12 gibi)'} {...text('ref')} />
                {isManager && (
                  <Select id={fieldId('user_id')} label="Danışman" searchable description="İlanla ilgilenen kişi" error={errors.user_id}
                    value={draft.user_id ? String(draft.user_id) : null} data={(users.data ?? []).map((u) => ({ value: String(u.id), label: u.name }))}
                    onChange={(v) => set({ user_id: v ? Number(v) : draft.user_id }, 'user_id')} />
                )}
              </SimpleGrid>
              <TextInput id={fieldId('day')} type="date" label="Yayına çıkış tarihi" description="Boş bırakılırsa ilanın eklendiği gün sayılır" max={today()}
                error={errors.day} value={day} style={{ maxWidth: 280 }}
                onChange={(e) => { setDay(e.currentTarget.value); if (errors.day) setErrors(({ day: _, ...rest }) => rest); }} />
              <div>
                <TextInput label="İlan bağlantısı" type="url" inputMode="url" placeholder="https://" maxLength={500}
                  description="İlanın sahibinden vb. sitedeki adresi" {...text('url')} />
                {draft.url && /^https?:\/\/\S+\.\S+/i.test(draft.url.trim()) && (
                  <Anchor href={draft.url.trim()} target="_blank" rel="noreferrer" size="sm" mt={6} display="inline-block">İlanı yeni sekmede aç</Anchor>
                )}
              </div>
            </Collapsible>
          </Stack>
        </form>

        <section className="card" style={{ padding: 16 }}>
          {initial?.id
            ? <ListingPhotos key={initial.id} listingId={initial.id} onChanged={onPhotosChanged} />
            : (
              <div>
                <Text fw={600} size="sm">Fotoğraflar</Text>
                <Text size="sm" c="dimmed">Fotoğrafları ilanı kaydettikten sonra ekleyebilirsiniz</Text>
              </div>
            )}
        </section>

        {/* Eylem çubuğu: pencere kaydırılsa da altta sabit kalır */}
        <Group justify="flex-end" gap="sm" wrap="nowrap" style={{
          position: 'sticky', bottom: 0, zIndex: 3, background: 'var(--mantine-color-body)', borderTop: '1px solid var(--xre-line)',
          margin: '0 calc(-1 * var(--mb-padding, var(--mantine-spacing-md))) calc(-1 * var(--mb-padding, var(--mantine-spacing-md)))',
          padding: '12px var(--mb-padding, var(--mantine-spacing-md)) calc(12px + env(safe-area-inset-bottom, 0px))',
        }}>
          <Button variant="default" onClick={onClose} style={isPhone ? { flex: 1 } : undefined}>{editing ? 'Kapat' : 'Vazgeç'}</Button>
          <Button type="submit" form={FORM_ID} loading={saving} disabled={saving} style={isPhone ? { flex: 2 } : { minWidth: 140 }}>Kaydet</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
