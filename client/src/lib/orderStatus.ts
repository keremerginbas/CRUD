/** Sipariş ve ödeme durumlarının Türkçe etiketleri ile tema uyumlu renk sınıfları. */
export const ORDER_STATUSES = [
  "pending",
  "paid",
  "confirmed",
  "production",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

const tone = {
  warning: "border-warning/30 bg-warning/10 text-warning",
  success: "border-success/30 bg-success/10 text-success",
  info: "border-info/30 bg-info/10 text-info",
  primary: "border-primary/30 bg-primary/10 text-primary",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  muted: "border-border bg-muted text-muted-foreground",
};

export const orderStatusConfig: Record<OrderStatus, { label: string; className: string }> = {
  pending: { label: "Beklemede", className: tone.warning },
  paid: { label: "Ödendi", className: tone.success },
  confirmed: { label: "Onaylandı", className: tone.info },
  production: { label: "Üretimde", className: tone.primary },
  preparing: { label: "Hazırlanıyor", className: tone.primary },
  shipped: { label: "Kargoda", className: tone.info },
  delivered: { label: "Teslim Edildi", className: tone.success },
  cancelled: { label: "İptal Edildi", className: tone.danger },
};

export function getOrderStatus(status: string) {
  return orderStatusConfig[status as OrderStatus] ?? { label: status, className: tone.muted };
}

const paymentStatusConfig: Record<string, { label: string; className: string }> = {
  pending: { label: "Ödeme bekleniyor", className: tone.warning },
  paid: { label: "Ödeme alındı", className: tone.success },
  failed: { label: "Ödeme başarısız", className: tone.danger },
};

export function getPaymentStatus(status: string) {
  return paymentStatusConfig[status] ?? { label: status, className: tone.muted };
}

export function formatPrice(value: number | string | null | undefined) {
  const amount = typeof value === "number" ? value : parseFloat(String(value ?? 0));
  return `${(Number.isFinite(amount) ? amount : 0).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ₺`;
}

export function formatDate(value: Date | string | number | null | undefined, withTime = false) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("tr-TR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function formatSize(width: unknown, height: unknown) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return "";
  return `${w.toLocaleString("tr-TR")} × ${h.toLocaleString("tr-TR")} m`;
}

/** "2026-12-30" biçimindeki blog tarihini "30 Aralık 2026" olarak yazar. */
export function formatBlogDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value ?? "";
  return new Date(`${value}T12:00:00Z`).toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
