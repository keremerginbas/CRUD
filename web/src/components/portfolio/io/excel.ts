// Excel okuma/yazma: iki kütüphane de yalnızca düğmeye basılınca yüklenir (ilk açılış hafif kalsın)
import { COLUMNS, toCells, type Cell, type ExportRow } from './parse';

export async function readXlsx(file: File): Promise<Cell[][]> {
  const { default: readXlsxFile } = await import('read-excel-file');
  return (await readXlsxFile(file)) as unknown as Cell[][];
}

// İlan satırlarından .xlsx üretir; başlıklar örnek dosyayla aynıdır
export async function buildXlsx(rows: ExportRow[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const header = COLUMNS.map((c) => ({ value: c.header, fontWeight: 'bold' as const }));
  const body = rows.map((r) => toCells(r).map((v, i) => {
    if (v === null || v === '') return null;
    // Yazılar hep yazı olarak yazılır ("=..." ile başlayan başlık formül sayılmaz)
    if (typeof v === 'number') return { value: v, type: Number, ...(COLUMNS[i].field === 'price' ? { format: '#,##0' } : {}) };
    return { value: String(v), type: String };
  }));
  return writeXlsxFile([header, ...body], {
    sheet: 'İlanlar', stickyRowsCount: 1, columns: COLUMNS.map((c) => ({ width: c.width })),
  }).toBlob();
}
