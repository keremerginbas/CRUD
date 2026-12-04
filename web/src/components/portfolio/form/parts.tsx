import { Chip, Group, SegmentedControl, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconChevronDown } from '@tabler/icons-react';
import { useEffect, useId, useState, type ReactNode } from 'react';

// Kısa başlıklı form bölümü (Temel bilgiler, Konum…)
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="card" aria-labelledby={id} style={{ padding: 16 }}>
      <Text id={id} component="h3" size="xs" fw={700} tt="uppercase" c="dimmed" mb="sm" style={{ letterSpacing: '0.06em', margin: '0 0 12px' }}>{title}</Text>
      <Stack gap="md">{children}</Stack>
    </section>
  );
}

// Az kullanılan alanlar: kapalı başlar, başlığa basınca açılır. Kapalıyken dolu alanların özeti görünür.
export function Collapsible({ title, summary, open, onToggle, children }: {
  title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="card" aria-labelledby={`${id}-baslik`}>
      <UnstyledButton onClick={onToggle} aria-expanded={open} aria-controls={`${id}-icerik`}
        style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: 16, borderRadius: 'var(--mantine-radius-lg)' }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <Text id={`${id}-baslik`} component="span" size="xs" fw={700} tt="uppercase" c="dimmed" style={{ display: 'block', letterSpacing: '0.06em' }}>{title}</Text>
          {!open && <Text component="span" size="sm" c="dimmed" truncate style={{ display: 'block', marginTop: 2 }}>{summary}</Text>}
        </span>
        <IconChevronDown size={18} aria-hidden style={{ flex: 'none', transition: 'transform 150ms', transform: open ? 'rotate(180deg)' : undefined }} />
      </UnstyledButton>
      <div id={`${id}-icerik`} hidden={!open} style={{ padding: '0 16px 16px' }}>
        <Stack gap="md">{children}</Stack>
      </div>
    </section>
  );
}

// Etiketli iki/üç seçenekli düğme grubu (Kategori, İşlem)
export function Choice<T extends string>({ label, value, onChange, data }: {
  label: string; value: T; onChange: (v: T) => void; data: { value: T; label: string }[];
}) {
  const id = useId();
  return (
    <div style={{ minWidth: 0 }}>
      <Text id={id} component="div" size="sm" fw={500} mb={4}>{label}</Text>
      <SegmentedControl fullWidth radius="xl" color="xre" aria-labelledby={id} value={value} onChange={(v) => onChange(v as T)} data={data} />
    </div>
  );
}

const ROOM_PRESETS = ['1+1', '2+1', '3+1', '4+1'];

// Oda sayısı: sık kullanılanlar tek dokunuşla, diğerleri elle yazılır
export function RoomsPicker({ value, onChange, inputId }: { value: string; onChange: (v: string) => void; inputId: string }) {
  const id = useId();
  const isPreset = ROOM_PRESETS.includes(value);
  const [custom, setCustom] = useState(!!value && !isPreset);
  useEffect(() => { if (value && !isPreset) setCustom(true); }, [value, isPreset]);
  return (
    <div role="group" aria-labelledby={id} style={{ minWidth: 0 }}>
      <Text id={id} component="div" size="sm" fw={500} mb={6}>Oda sayısı</Text>
      <Group gap={8}>
        {ROOM_PRESETS.map((r) => (
          <Chip key={r} radius="xl" checked={!custom && value === r} onChange={(on) => { setCustom(false); onChange(on ? r : ''); }}>{r}</Chip>
        ))}
        <Chip radius="xl" checked={custom} onChange={(on) => { setCustom(on); onChange(''); }}>Diğer</Chip>
      </Group>
      {custom && (
        <TextInput id={inputId} mt="xs" aria-label="Oda sayısı (elle)" placeholder="Örn. 5+2 ya da stüdyo" maxLength={12} autoFocus={!value}
          value={value} onChange={(e) => onChange(e.currentTarget.value)} style={{ maxWidth: 240 }} />
      )}
    </div>
  );
}
