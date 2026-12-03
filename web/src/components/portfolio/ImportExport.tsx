// Excel'den ilan aktarma / Excel'e alma: dosya tarayıcıda okunur, önce denenir (hiçbir şey yazılmaz), onaylanınca kaydedilir
import { useRef, useState } from 'react';
import { Alert, Badge, Button, Group, List, Modal, ScrollArea, Stack, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDownload, IconFileSpreadsheet, IconUpload } from '@tabler/icons-react';
import { api, saveBlob } from '../../api';
import { MANAGERS, useSession } from '../../session';
import { CATEGORY_LABELS, DEAL_LABELS, SAMPLE_ROWS, decodeCsv, fold, headerOf, mapTable, parseCsv, type Cell, type ExportRow, type ImportRow, type Parsed } from './io/parse';

type RowError = { row: number; message: string };
type ImportResult = { created: number; updated: number; skipped: number; errors: RowError[] };
type Stage = { parsed: Parsed; fileName: string; check: ImportResult; done?: ImportResult };

const CHUNK = 200; // sunucu bir istekte en çok 200 satır alır
const CHUNK_BYTES = 1_500_000; // sunucu bir istekte en çok 2 MB alır; pay bırakılır
const MAX_FILE_ROWS = 2000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const PREVIEW_ROWS = 5;
const SHOWN_ERRORS = 100;
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Beklenmeyen bir hata oluştu');

async function readTable(file: File): Promise<Cell[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) return parseCsv(decodeCsv(await file.arrayBuffer()));
  if (name.endsWith('.xlsx')) {
    try { return await (await import('./io/excel')).readXlsx(file); } catch { throw new Error('Excel dosyası okunamadı. Dosya bozuk ya da şifreli olabilir.'); }
  }
  if (name.endsWith('.xls')) throw new Error('Eski Excel (.xls) dosyası okunamıyor. Excel’de “Farklı Kaydet” ile .xlsx olarak kaydedip yeniden deneyin.');
  throw new Error('Yalnızca Excel (.xlsx) ya da CSV dosyası seçebilirsiniz.');
}

// Satırları sunucunun sınırlarına sığan parçalara böler: en çok 200 satır ve yaklaşık 1,5 MB.
// Tek başına sığmayan satır gönderilmez, hata olarak bildirilir
function chunk(rows: ImportRow[]) {
  const size = new TextEncoder();
  const parts: ImportRow[][] = [], tooBig: RowError[] = [];
  let part: ImportRow[] = [], bytes = 0;
  for (const r of rows) {
    const n = size.encode(JSON.stringify(r)).length + 1;
    if (n > CHUNK_BYTES) { tooBig.push({ row: r.row, message: 'Bu satırdaki yazılar çok uzun; kısaltıp yeniden deneyin' }); continue; }
    if (part.length >= CHUNK || bytes + n > CHUNK_BYTES) { parts.push(part); part = []; bytes = 0; }
    part.push(r); bytes += n;
  }
  if (part.length) parts.push(part);
  return { parts, tooBig };
}

// Satırları parça parça gönderir ve sonuçları toplar
async function send(rows: ImportRow[], dryRun: boolean): Promise<ImportResult> {
  const { parts, tooBig } = chunk(rows);
  const total: ImportResult = { created: 0, updated: 0, skipped: 0, errors: [...tooBig] };
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    try {
      const r = await api<ImportResult>('/api/listings/import', { method: 'POST', body: { rows: part, dry_run: dryRun } });
      total.created += r.created; total.updated += r.updated; total.skipped += r.skipped; total.errors.push(...r.errors);
    } catch (e) {
      // Deneme sırasında hata: hiçbir şey yazılmadı, kullanıcıya olduğu gibi söylenir.
      // Kayıt sırasında hata: önceki parçalar yazıldı; kalan satırlar hata olarak gösterilir
      if (dryRun || i === 0) throw e;
      total.errors.push(...parts.slice(i).flat().map((r) => ({ row: r.row, message: `Aktarılamadı: ${errText(e)}` })));
      break;
    }
  }
  return total;
}

// Dosyada aynı ilan no birden fazla geçiyorsa yalnızca ilki gönderilir
function splitDuplicates(rows: ImportRow[]) {
  const seen = new Set<string>();
  const unique: ImportRow[] = [], errors: RowError[] = [];
  for (const r of rows) {
    const ref = typeof r.ref === 'string' ? r.ref.trim() : '';
    if (ref && seen.has(ref)) errors.push({ row: r.row, message: `"${ref}" ilan no bu dosyada birden fazla kez geçiyor; yalnızca ilki alındı` });
    else { if (ref) seen.add(ref); unique.push(r); }
  }
  return { unique, errors };
}

const byRow = (a: RowError, b: RowError) => a.row - b.row;
const label = (map: Record<string, string>, v: unknown) => (v == null || v === '' ? '—' : map[fold(v)] ?? String(v));
const priceText = (v: unknown) => (typeof v === 'number' ? `${Math.round(v).toLocaleString('tr-TR')} ₺` : v ? String(v) : '—');

function Counts({ r, planned }: { r: ImportResult; planned: boolean }) {
  return (
    <Group gap="xs">
      <Badge color="lime" variant="light" size="lg">{r.created} yeni ilan {planned ? 'eklenecek' : 'eklendi'}</Badge>
      <Badge color="blue" variant="light" size="lg">{r.updated} ilan {planned ? 'güncellenecek' : 'güncellendi'}</Badge>
      {r.skipped > 0 && <Badge color="gray" variant="light" size="lg">{r.skipped} ilanda değişiklik yok</Badge>}
      {r.errors.length > 0 && <Badge color="red" variant="light" size="lg">{r.errors.length} satır {planned ? 'aktarılamayacak' : 'aktarılamadı'}</Badge>}
    </Group>
  );
}

function ErrorList({ errors }: { errors: RowError[] }) {
  if (!errors.length) return null;
  return (
    <Alert color="red" variant="light" radius="md" title="Aktarılamayan satırlar">
      <Text size="sm" mb={6}>Diğer satırlar bundan etkilenmez. Dosyada bu satırları düzeltip yeniden aktarabilirsiniz.</Text>
      <ScrollArea.Autosize mah={180}>
        <List size="sm" spacing={2}>
          {errors.slice(0, SHOWN_ERRORS).map((e, i) => <List.Item key={i}><b>{e.row}. satır:</b> {e.message}</List.Item>)}
        </List>
        {errors.length > SHOWN_ERRORS && <Text size="sm" c="dimmed" mt={4}>… ve {errors.length - SHOWN_ERRORS} satır daha</Text>}
      </ScrollArea.Autosize>
    </Alert>
  );
}

export function ImportExport({ onDone }: { onDone: () => void }) {
  const { me } = useSession();
  const isManager = !!me && MANAGERS.includes(me.role);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'read' | 'save' | 'export' | 'sample' | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const fail = (title: string, e: unknown) => notifications.show({ color: 'red', title, message: errText(e) });

  async function pick(file: File) {
    setBusy('read');
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('Dosya çok büyük (en çok 5 MB). Fotoğraf ya da gereksiz sayfaları çıkarıp yeniden deneyin.');
      const parsed = mapTable(await readTable(file));
      if (parsed.missing.length) throw new Error(`Dosyada “${parsed.missing.map(headerOf).join('”, “')}” sütunu bulunamadı. İlk satırda sütun başlıkları olmalı; “Örnek dosya”ya bakabilirsiniz.`);
      if (!parsed.rows.length) throw new Error('Dosyada aktarılacak ilan bulunamadı.');
      if (parsed.rows.length > MAX_FILE_ROWS) throw new Error(`Dosyada ${parsed.rows.length} ilan var; bir seferde en çok ${MAX_FILE_ROWS} ilan aktarılabilir. Dosyayı bölüp yeniden deneyin.`);
      const { unique, errors } = splitDuplicates(parsed.rows);
      const check = await send(unique, true);
      check.errors = [...check.errors, ...errors].sort(byRow);
      setRows(unique);
      setStage({ parsed, fileName: file.name, check });
    } catch (e) {
      fail('Dosya aktarılamadı', e);
    } finally {
      setBusy(null);
    }
  }

  async function confirm() {
    if (!stage) return;
    setBusy('save');
    try {
      const done = await send(rows, false);
      // Dosyada tekrar eden ilan no satırları gönderilmedi; sonuçta da görünsün
      const local = stage.check.errors.filter((e) => e.message.includes('bu dosyada birden fazla') && !done.errors.some((d) => d.row === e.row));
      done.errors = [...done.errors, ...local].sort(byRow);
      setStage({ ...stage, done });
      onDone();
    } catch (e) {
      fail('İlanlar aktarılamadı', e);
    } finally {
      setBusy(null);
    }
  }

  async function download(kind: 'export' | 'sample') {
    setBusy(kind);
    try {
      const data = kind === 'sample' ? SAMPLE_ROWS : (await api<{ rows: ExportRow[] }>('/api/listings/export')).rows;
      if (kind === 'export' && !data.length) {
        notifications.show({ color: 'yellow', title: 'Alınacak ilan yok', message: isManager ? 'Henüz hiç ilan eklenmemiş.' : 'Üzerinize kayıtlı ilan yok.' });
        return;
      }
      const { buildXlsx } = await import('./io/excel');
      saveBlob(await buildXlsx(data), kind === 'sample' ? 'ilan-aktarma-ornek.xlsx' : `ilanlar-${today()}.xlsx`);
    } catch (e) {
      fail(kind === 'sample' ? 'Örnek dosya hazırlanamadı' : 'Excel dosyası hazırlanamadı', e);
    } finally {
      setBusy(null);
    }
  }

  const close = () => { if (busy !== 'save') { setStage(null); setRows([]); } };
  const check = stage?.check;
  const willWrite = check ? check.created + check.updated : 0;

  return (
    <>
      <Group justify="flex-end" gap="xs">
        <input
          ref={input} type="file" hidden accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void pick(f); }}
        />
        <Button size="xs" variant="light" leftSection={<IconUpload size={15} />} loading={busy === 'read'} disabled={!!busy && busy !== 'read'} onClick={() => input.current?.click()}>
          Excel'den aktar
        </Button>
        <Button size="xs" variant="default" leftSection={<IconDownload size={15} />} loading={busy === 'export'} disabled={!!busy && busy !== 'export'} onClick={() => void download('export')}>
          Excel'e al
        </Button>
        <Button size="xs" variant="subtle" color="gray" leftSection={<IconFileSpreadsheet size={15} />} loading={busy === 'sample'} disabled={!!busy && busy !== 'sample'} onClick={() => void download('sample')}>
          Örnek dosya
        </Button>
      </Group>

      <Modal opened={!!stage} onClose={close} title={stage?.done ? 'Aktarma tamamlandı' : 'Excel’den ilan aktar'} centered radius="lg" size="xl" closeOnClickOutside={false}>
        {stage && check && !stage.done && (
          <Stack gap="md">
            <Text size="sm">
              <b>{stage.fileName}</b> dosyasında <b>{stage.parsed.rows.length}</b> ilan bulundu. Henüz hiçbir şey kaydedilmedi; aşağıdaki özeti kontrol edip onaylayın.
            </Text>
            <Counts r={check} planned />
            <Text size="sm" c="dimmed">
              İlan no panelde zaten varsa o ilan güncellenir, yoksa yeni ilan eklenir. Boş bırakılan hücreler ilandaki mevcut bilgiyi silmez.
              {!isManager && ' Yalnızca kendi ilanlarınızı güncelleyebilirsiniz; yeni ilanlar sizin adınıza eklenir.'}
            </Text>

            <div>
              <Text size="sm" fw={600} mb={4}>İlk {Math.min(PREVIEW_ROWS, stage.parsed.rows.length)} satır</Text>
              <ScrollArea>
                <Table striped withTableBorder fz="sm" miw={560}>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Satır</Table.Th><Table.Th>İlan No</Table.Th><Table.Th>Başlık</Table.Th><Table.Th>Tür</Table.Th><Table.Th>İşlem</Table.Th><Table.Th>Fiyat</Table.Th><Table.Th>İlçe</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {stage.parsed.rows.slice(0, PREVIEW_ROWS).map((r) => (
                      <Table.Tr key={r.row}>
                        <Table.Td>{r.row}</Table.Td>
                        <Table.Td>{r.ref ?? '—'}</Table.Td>
                        <Table.Td maw={240}><Text size="sm" truncate>{r.title ?? '—'}</Text></Table.Td>
                        <Table.Td>{label(CATEGORY_LABELS, r.category)}</Table.Td>
                        <Table.Td>{label(DEAL_LABELS, r.deal)}</Table.Td>
                        <Table.Td style={{ whiteSpace: 'nowrap' }}>{priceText(r.price)}</Table.Td>
                        <Table.Td>{r.district ?? '—'}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </ScrollArea>
            </div>

            <Text size="sm">
              <b>Okunan sütunlar:</b> {stage.parsed.mapped.map((m) => (fold(m.header) === fold(headerOf(m.field)) ? m.header : `${m.header} → ${headerOf(m.field)}`)).join(', ')}
            </Text>
            {stage.parsed.ignored.length > 0 && (
              <Alert color="yellow" variant="light" radius="md" title="Bu sütunlar aktarılmayacak">
                <Text size="sm">Panelde karşılığı olmadığı için yok sayılacak: {stage.parsed.ignored.join(', ')}</Text>
              </Alert>
            )}
            {(stage.parsed.sampleRows > 0 || stage.parsed.emptyRows > 0) && (
              <Text size="sm" c="dimmed">
                {[stage.parsed.sampleRows > 0 && `${stage.parsed.sampleRows} örnek satır`, stage.parsed.emptyRows > 0 && `${stage.parsed.emptyRows} boş satır`].filter(Boolean).join(' ve ')} atlandı.
              </Text>
            )}
            <ErrorList errors={check.errors} />

            <Group justify="flex-end">
              <Button variant="default" onClick={close} disabled={busy === 'save'}>Vazgeç</Button>
              <Button loading={busy === 'save'} disabled={willWrite === 0} onClick={() => void confirm()}>
                {willWrite === 0 ? 'Aktarılacak ilan yok' : `${willWrite} ilanı aktar`}
              </Button>
            </Group>
          </Stack>
        )}
        {stage?.done && (
          <Stack gap="md">
            <Text size="sm"><b>{stage.fileName}</b> dosyası işlendi.</Text>
            <Counts r={stage.done} planned={false} />
            <ErrorList errors={stage.done.errors} />
            <Group justify="flex-end"><Button onClick={close}>Tamam</Button></Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
