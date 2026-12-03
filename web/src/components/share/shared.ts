// Paylaşım bağlantısı ve kartvizit: sunucudan gelen biçimler ve ortak yardımcılar
export type ShareLink = {
  id: number; token: string; path: string; note: string | null; views: number; last_view_at: string | null;
  created_at: string; expires_at: string | null; expired: boolean; show_price: boolean; user_name: string | null;
};

export type Card = {
  enabled: boolean; slug: string; suggested_slug: string; title: string; bio: string; whatsapp: string;
  photo_url: string | null; name: string; default_title: string; line: string | null;
  path: string | null; url: string | null; qr_svg: string | null;
};

// Girişsiz sayfaların tam adresi (panel ile aynı alan adında yayınlanır)
export const publicUrl = (path: string) => `${window.location.origin}${path}`;
export const whatsAppShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

// Panoya kopyalar; tarayıcı izin vermezse false döner
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
