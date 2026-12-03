import { Button, FileButton, Progress, Stack, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconUpload } from '@tabler/icons-react';
import { useState } from 'react';
import { api } from '../../api';
import { toastError, toastOk } from '../maskedCall';

// İlan5 eklentisinin JSON yedeğinden pazar ilanlarını yükler.
// Dosya tarayıcıda okunur; sunucuya yalnızca piyasa alanları gider (satıcı adı, telefon, açıklama, not GİTMEZ).
const SAFE_DETAILS = ['İmar Durumu', 'Kaks (Emsal)', 'Gabari', 'Tapu Durumu', 'Arsa Tipi', 'Oda Sayısı', 'Bina Yaşı', 'Bulunduğu Kat', 'Isıtma', 'Krediye Uygun'];
const CHUNK = 100;

type Raw = Record<string, unknown> & { location?: Record<string, unknown>; rawDetails?: Record<string, unknown>; monitoring?: { status?: string } };

function marketRecord(r: Raw) {
  const details: Record<string, string> = {};
  for (const k of SAFE_DETAILS) if (r.rawDetails?.[k]) details[k] = String(r.rawDetails[k]).slice(0, 200);
  return {
    source: r.source, listingId: r.listingId, url: r.url, title: r.title, price: r.price, currency: r.currency, area: r.area, category: r.category,
    location: { city: r.location?.city ?? '', district: r.location?.district ?? '', neighborhood: r.location?.neighborhood ?? '' },
    rawDetails: details, capturedAt: r.capturedAt ?? r.updatedAt ?? '', deletedAt: r.deletedAt ?? null,
    monitoring: r.monitoring?.status ? { status: r.monitoring.status } : undefined,
  };
}

export function ImportBackup({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = async (file: File | null) => {
    if (!file) return;
    try {
      if (file.size > 80 * 1024 * 1024) throw new Error('Dosya en fazla 80 MB olabilir');
      let data: unknown;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('Dosya okunamadı; İlan5 panelinden indirdiğiniz JSON yedeğini seçin'); }
      const rows = (Array.isArray(data) ? data : (data as { records?: unknown[] })?.records) as Raw[] | undefined;
      if (!Array.isArray(rows) || !rows.length) throw new Error('Dosyada ilan kaydı bulunamadı');
      // Araç ilanları pazar bölümüne alınmaz
      const records = rows.filter((r) => r && typeof r === 'object' && r.listingId && r.title && r.category !== 'arac').map(marketRecord);
      if (!records.length) throw new Error('Dosyada emlak ilanı bulunamadı');
      let saved = 0, skipped = rows.length - records.length;
      setProgress({ done: 0, total: records.length });
      for (let i = 0; i < records.length; i += CHUNK) {
        const r = await api<{ saved: number; skipped: number }>('/api/market/import', { method: 'POST', body: { records: records.slice(i, i + CHUNK) } });
        saved += r.saved; skipped += r.skipped;
        setProgress({ done: Math.min(i + CHUNK, records.length), total: records.length });
      }
      toastOk(`${saved.toLocaleString('tr-TR')} ilan yüklendi${skipped ? `, ${skipped.toLocaleString('tr-TR')} kayıt atlandı` : ''}`);
      onDone();
    } catch (e) { toastError(e); } finally { setProgress(null); }
  };

  const ask = (file: File | null) => file && modals.openConfirmModal({
    title: 'İlan5 yedeğini yükle', centered: true,
    children: (
      <Stack gap="xs">
        <Text size="sm"><b>{file.name}</b> dosyasındaki emlak ilanları Pazar bölümüne yüklenecek.</Text>
        <Text size="sm" c="dimmed">Yalnızca ilan bilgisi yüklenir: başlık, fiyat, m², konum, bağlantı. Satıcı adı, telefon, açıklama ve notlar bu bilgisayardan çıkmaz.</Text>
      </Stack>
    ),
    labels: { confirm: 'Yükle', cancel: 'Vazgeç' }, onConfirm: () => run(file),
  });

  if (progress) {
    return (
      <Stack gap={4} style={{ minWidth: 200 }}>
        <Text size="xs" c="dimmed">Yükleniyor: {progress.done.toLocaleString('tr-TR')} / {progress.total.toLocaleString('tr-TR')}</Text>
        <Progress value={(progress.done / progress.total) * 100} size="sm" radius="xl" animated />
      </Stack>
    );
  }
  return (
    <FileButton onChange={ask} accept="application/json,.json">
      {(props) => <Button {...props} variant="default" leftSection={<IconUpload size={16} />}>İlan5 yedeğini yükle</Button>}
    </FileButton>
  );
}
