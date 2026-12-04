import { Anchor, Badge, Button, CloseButton, Group, MultiSelect, Select, SimpleGrid, Stack, Text, TextInput, type ComboboxItem, type OptionsFilter } from '@mantine/core';
import { IconMapPin, IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { api } from '../../api';
import type { Region } from '../../types';

type Hood = { name: string; semt: string[] };
type HoodList = { neighborhoods: Hood[]; semts: string[] };

// Arama: Türkçe harf farkı gözetmez ("istanbul" = "İstanbul", "cankaya" = "Çankaya")
const fold = (s: string) => s.trim().toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}+/gu, '').replace(/ı/g, 'i');
const isItem = (o: unknown): o is ComboboxItem => !!o && typeof o === 'object' && 'value' in o;
const trFilter: OptionsFilter = ({ options, search }) => {
  const s = fold(search);
  if (!s) return options;
  const out: typeof options = [];
  for (const o of options) {
    if (isItem(o)) { if (fold(o.label).includes(s)) out.push(o); continue; }
    const items = o.items.filter((i) => fold(i.label).includes(s));
    if (items.length) out.push({ ...o, items });
  }
  return out;
};

// Yer listeleri sayfa açıkken bir kez indirilir (aynı il / ilçe yeniden seçilince beklenmez); hata olursa yeniden denenir
const cache = new Map<string, Promise<unknown>>();
function fetchGeo<T>(path: string): Promise<T> {
  let hit = cache.get(path) as Promise<T> | undefined;
  if (!hit) {
    hit = api<T>(path);
    cache.set(path, hit);
    hit.catch(() => cache.delete(path));
  }
  return hit;
}
function useGeo<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: boolean }>({ path: null, data: null, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    let live = true;
    fetchGeo<T>(path).then((data) => { if (live) setState({ path, data, error: false }); }, () => { if (live) setState({ path, data: null, error: true }); });
    return () => { live = false; };
  }, [path, attempt]);
  const current = state.path === path;
  return {
    data: path && current ? state.data : null,
    error: !!path && current && state.error,
    loading: !!path && !current,
    retry: () => { setState({ path: null, data: null, error: false }); setAttempt((n) => n + 1); },
  };
}

const lower = (s: string | null) => (s ?? '').trim().toLocaleLowerCase('tr-TR');
// Aynı adı taşıyan semt ve mahalle ayrı yerlerdir (türü bilinmeyen eski kayıt ikisiyle de aynı sayılır)
const sameRegion = (a: Region, b: Region) => lower(a.district) === lower(b.district) && lower(a.neighborhood) === lower(b.neighborhood) && lower(a.city) === lower(b.city)
  && (a.kind ?? b.kind) === (b.kind ?? a.kind);
// Listeye bölgeleri ekler (aynısı varsa ya da sınır dolduysa eklemez)
export const withRegions = (list: Region[], extra: Region[], max: number) => extra.reduce(
  (out, r) => (out.length >= max || out.some((x) => sameRegion(x, r)) ? out : [...out, r]), list);

export const regionText = (r: Region, withCity = false) => [withCity ? r.city : null, r.district, r.neighborhood && r.kind === 'semt' ? `${r.neighborhood} (semt)` : r.neighborhood]
  .filter(Boolean).join(' · ');
export const regionKey = (r: Region) => `${r.city}|${r.district}|${r.neighborhood}|${r.kind ?? ''}`;

// Bölge rozeti: "Çankaya · Çukurambar Mh." (withCity ile başında il de yazar). onRemove verilirse çarpı ile kaldırılır.
export function RegionBadge({ region, onRemove, disabled, withCity }: { region: Region; onRemove?: () => void; disabled?: boolean; withCity?: boolean }) {
  const label = regionText(region, withCity);
  return (
    <Badge
      size="md" variant="light" color="xre" style={{ textTransform: 'none', maxWidth: '100%' }} title={regionText(region, true)}
      pr={onRemove ? 2 : undefined} leftSection={<IconMapPin size={12} />}
      rightSection={onRemove && <CloseButton size="xs" variant="transparent" c="inherit" disabled={disabled} onClick={onRemove} aria-label={`${label} bölgesini kaldır`} />}
    >
      {label}
    </Badge>
  );
}

function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return <>{what} yüklenemedi. <Anchor component="button" type="button" size="xs" onClick={onRetry}>Tekrar dene</Anchor></>;
}

type Props = {
  value: Region[];
  onChange: (next: Region[]) => void;
  max: number;
  // Seçilip henüz "Bölgeyi ekle"ye basılmamış bölgeler (kaydederken unutulmasın diye üst bileşene bildirilir)
  onPending?: (pending: Region[]) => void;
  // Yönetici için: listede olmayan bir semt adı elle yazılabilir
  allowCustom?: boolean;
  emptyText?: string;
};

// Bölge seçici: İl → İlçe → (isteğe bağlı) mahalle / semt. "Bölgeyi ekle" seçilen her mahalle / semt için bir bölge ekler;
// mahalle seçilmediyse ilçenin tamamı tek bölge olur. Üye ol formunda ve Ekip sayfasında aynı bileşen kullanılır.
export function RegionPicker({ value, onChange, max, onPending, allowCustom, emptyText = 'Henüz bölge eklenmedi.' }: Props) {
  const [city, setCity] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState('');

  const cities = useGeo<{ cities: string[] }>('/api/geo/cities');
  const districts = useGeo<{ districts: string[] }>(city ? `/api/geo/districts?${new URLSearchParams({ city })}` : null);
  const hoods = useGeo<HoodList>(city && district ? `/api/geo/neighborhoods?${new URLSearchParams({ city, district })}` : null);

  // Seçenek değerleri: "s:Balgat" semt, "m:Çukurambar Mh." mahalle
  const hoodOptions = useMemo(() => {
    if (!hoods.data) return [];
    const count = new Map<string, number>();
    for (const h of hoods.data.neighborhoods) for (const s of h.semt) count.set(s, (count.get(s) ?? 0) + 1);
    const semts = hoods.data.semts.map((s) => ({ value: `s:${s}`, label: `${s} (${count.get(s) ?? 0} mahalle)` }));
    const items = hoods.data.neighborhoods.map((h) => ({ value: `m:${h.name}`, label: h.name }));
    return [...(semts.length ? [{ group: 'Semtler', items: semts }] : []), ...(items.length ? [{ group: 'Mahalleler', items }] : [])];
  }, [hoods.data]);

  const full = value.length >= max;
  const customText = customOpen ? custom.trim().replace(/\s+/g, ' ') : '';
  const pending = useMemo<Region[]>(() => {
    if (!city || !district) return [];
    const chosen: Region[] = picks.map((p) => ({ city, district, neighborhood: p.slice(2), kind: p.startsWith('s:') ? 'semt' : 'mahalle' }));
    if (customText) chosen.push({ city, district, neighborhood: customText });
    return chosen.length ? chosen : [{ city, district, neighborhood: null }];
  }, [city, district, picks, customText]);
  useEffect(() => { onPending?.(pending); }, [pending, onPending]);
  const overflow = value.length + pending.length > max;

  const pickCity = (v: string | null) => { setCity(v); setDistrict(null); setPicks([]); };
  const pickDistrict = (v: string | null) => { setDistrict(v); setPicks([]); };
  const add = () => {
    if (!pending.length || full) return;
    onChange(withRegions(value, pending, max));
    setDistrict(null); setPicks([]); setCustom('');
  };
  // Enter açık listeden seçim yapar (Mantine kendi işler); liste kapalıyken formu göndermesin, seçili bölgeyi eklesin
  const onEnter = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.defaultPrevented || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    add();
  };

  return (
    <Stack gap="xs" onKeyDown={onEnter}>
      {value.length > 0
        ? (
          <Group gap={6} role="list" aria-label="Seçilen bölgeler">
            {value.map((r, i) => (
              <div key={regionKey(r)} role="listitem" style={{ maxWidth: '100%', display: 'flex' }}>
                <RegionBadge region={r} withCity onRemove={() => onChange(value.filter((_, j) => j !== i))} />
              </div>
            ))}
          </Group>
        )
        : <Text size="sm" c="dimmed">{emptyText}</Text>}
      <SimpleGrid cols={2} spacing="xs">
        <Select
          label="İl" placeholder={cities.loading ? 'Yükleniyor…' : 'İl seçin'} searchable selectFirstOptionOnChange filter={trFilter} value={city} onChange={pickCity}
          data={cities.data?.cities ?? []} disabled={full || !cities.data} nothingFoundMessage="Bulunamadı" maxDropdownHeight={240}
          error={cities.error ? <LoadError what="İller" onRetry={cities.retry} /> : undefined} autoComplete="off"
        />
        <Select
          label="İlçe" placeholder={!city ? 'Önce il seçin' : districts.loading ? 'Yükleniyor…' : 'İlçe seçin'} searchable selectFirstOptionOnChange filter={trFilter}
          value={district} onChange={pickDistrict} data={districts.data?.districts ?? []} disabled={full || !city || !districts.data}
          nothingFoundMessage="Bulunamadı" maxDropdownHeight={240} autoComplete="off"
          error={districts.error ? <LoadError what="İlçeler" onRetry={districts.retry} /> : undefined}
        />
      </SimpleGrid>
      <MultiSelect
        label="Mahalle / semt" searchable selectFirstOptionOnChange filter={trFilter} value={picks} onChange={setPicks} data={hoodOptions} clearable hidePickedOptions
        placeholder={picks.length ? undefined : !district ? 'Önce ilçe seçin' : hoods.loading ? 'Yükleniyor…' : 'Boş bırakırsanız ilçenin tamamı'}
        disabled={full || !district || !hoods.data} nothingFoundMessage="Bulunamadı" maxDropdownHeight={260} autoComplete="off"
        error={hoods.error ? <LoadError what="Mahalleler" onRetry={hoods.retry} /> : undefined}
      />
      {allowCustom && district && !full && (customOpen
        ? <TextInput label="Listede olmayan semt / mahalle" placeholder="ör. Çukurambar" value={custom} onChange={(e) => setCustom(e.currentTarget.value)} maxLength={80} autoFocus />
        : <Anchor component="button" type="button" size="xs" ta="left" onClick={() => setCustomOpen(true)}>Aradığınız yer listede yoksa elle yazın</Anchor>)}
      <Group justify="space-between" gap="xs" align="center" wrap="nowrap">
        <Text size="xs" c={overflow && !full ? 'yellow.5' : 'dimmed'} style={{ flex: 1 }} aria-live="polite">
          {full ? `En çok ${max} bölge eklenebilir.`
            : overflow ? `En çok ${max} bölge eklenebilir; fazlası eklenmez.`
              : pending.length ? (pending[0].neighborhood ? `${pending.length} bölge eklenecek.` : `${district} ilçesinin tamamı eklenecek.`)
                : `${value.length} / ${max} bölge`}
        </Text>
        <Button variant="light" leftSection={<IconPlus size={16} />} onClick={add} disabled={!pending.length || full}>Bölgeyi ekle</Button>
      </Group>
    </Stack>
  );
}
