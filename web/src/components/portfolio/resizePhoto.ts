// Fotoğrafı tarayıcıda küçültüp JPEG'e çevirir: sunucuya büyük hali ve küçük kopyası birlikte gider.
// Büyük hali: uzun kenar en çok 1600 px; küçük kopya: uzun kenar en çok 480 px.
const FULL_SIDE = 1600;
const FULL_QUALITY = 0.82;
const FULL_MAX_BYTES = 1.4 * 1024 * 1024;
const THUMB_SIDE = 480;
const THUMB_QUALITY = 0.75;
const THUMB_MAX_BYTES = 140 * 1024;
// Küçültülmeden önce kabul edilen en büyük dosya (telefonu kilitlememek için)
const SOURCE_MAX_BYTES = 40 * 1024 * 1024;

export type ResizedPhoto = { image: string; thumb: string };
type Source = { width: number; height: number; draw: CanvasImageSource; close: () => void };

// "data:image/jpeg;base64,..." yazısının çözülünce kaç bayt edeceği
const dataUrlBytes = (url: string) => Math.floor(((url.length - url.indexOf(',') - 1) * 3) / 4);

// Fotoğrafı açar. Telefonla çekilen fotoğrafın yönü (EXIF) korunur; eski tarayıcıda <img> ile açılır.
async function open(file: File): Promise<Source> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { width: bmp.width, height: bmp.height, draw: bmp, close: () => bmp.close() };
    } catch { /* <img> ile denenir */ }
  }
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Bu dosya fotoğraf olarak açılamadı'));
      img.src = src;
    });
    return { width: img.naturalWidth, height: img.naturalHeight, draw: img, close: () => {} };
  } finally {
    // Görsel belleğe alındıktan sonra geçici adres bırakılır
    setTimeout(() => URL.revokeObjectURL(src), 0);
  }
}

// Uzun kenarı maxSide olacak şekilde çizer ve JPEG verir; sınırı aşarsa kaliteyi adım adım düşürür
function encode(source: Source, maxSide: number, quality: number, maxBytes: number): string | null {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Tarayıcı fotoğrafı işleyemedi');
  // Saydam görsellerde (PNG) arka plan siyah çıkmasın
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = 'high';
  c.drawImage(source.draw, 0, 0, canvas.width, canvas.height);
  try {
    for (let q = quality; q >= 0.4; q -= 0.1) {
      const url = canvas.toDataURL('image/jpeg', q);
      if (!url.startsWith('data:image/jpeg')) throw new Error('Tarayıcı fotoğrafı JPEG olarak kaydedemedi');
      if (dataUrlBytes(url) <= maxBytes) return url;
    }
    return null;
  } finally {
    // Bellek hemen geri verilsin (telefonlarda art arda yüklemede önemli)
    canvas.width = 0; canvas.height = 0;
  }
}

// Dosyayı okur, küçültür ve sunucunun beklediği iki JPEG'i (base64) döner. Hata iletileri Türkçedir.
export async function resizePhoto(file: File): Promise<ResizedPhoto> {
  if (!file.type.startsWith('image/')) throw new Error('Bu dosya bir fotoğraf değil');
  if (file.size > SOURCE_MAX_BYTES) throw new Error('Fotoğraf çok büyük (en çok 40 MB)');
  const source = await open(file);
  try {
    if (!source.width || !source.height) throw new Error('Bu dosya fotoğraf olarak açılamadı');
    // Kalite düşürmek yetmezse biraz daha küçük ölçüyle bir kez daha denenir
    const image = encode(source, FULL_SIDE, FULL_QUALITY, FULL_MAX_BYTES) ?? encode(source, 1200, 0.7, FULL_MAX_BYTES);
    const thumb = encode(source, THUMB_SIDE, THUMB_QUALITY, THUMB_MAX_BYTES) ?? encode(source, 320, 0.6, THUMB_MAX_BYTES);
    if (!image || !thumb) throw new Error('Fotoğraf çok büyük, küçültülemedi');
    return { image, thumb };
  } finally {
    source.close();
  }
}
