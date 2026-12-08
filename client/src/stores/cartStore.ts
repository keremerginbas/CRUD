import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { toast } from "sonner";
import { calculateCardPrice, CARD_PRODUCT, describeCardOptions, sanitizeCardDesign } from "@shared/cards";
import { calculateUnitPrice, getProductBySlug, products } from "@shared/catalog";

export interface CartItem {
  id: string;
  /** "card": kartvizit paketi (adet tasarımın içindedir, sepette tek kalemdir). Belirtilmezse branda. */
  kind?: "tarp" | "card";
  /** Katalogdaki ürün adresi; fiyat ve sipariş bu alana göre hesaplanır. */
  productSlug: string;
  /** Eski sepet kayıtlarıyla uyumluluk için tutulur. */
  productId?: number;
  productName: string;
  quantity: number;
  /** İstemci tarafı tahmini birim fiyat. Kesin tutarı sunucu hesaplar. */
  unitPrice: number;
  width: number;
  height: number;
  color?: string;
  material?: string;
  customText?: string;
  /** Yalnızca oturum içinde tutulur; data URL ise saklanmaz. */
  logoUrl?: string;
  designData?: Record<string, unknown>;
  /** Tasarım editöründen alınan, küçültülmüş ön izleme görseli. */
  designImage?: string;
  /** Kartvizitin arka yüz baskı görseli. */
  designImageBack?: string;
}

/** Sepete eklerken kabul edilen girdi; eksik alanlar katalogdan tamamlanır. */
export type CartItemInput = Omit<CartItem, "id" | "productSlug" | "width" | "height" | "unitPrice" | "productName"> & {
  productSlug?: string;
  productName?: string;
  unitPrice?: number;
  width: number | string;
  height: number | string;
};

interface CartStore {
  items: CartItem[];
  addItem: (item: CartItemInput) => boolean;
  removeItem: (id: string) => void;
  updateQty: (id: string, quantity: number) => void;
  clearCart: () => void;
  getTotalPrice: () => number;
  getTotalItems: () => number;
}

export const MAX_QUANTITY = 100;

function generateId() {
  return Math.random().toString(36).slice(2, 11);
}

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampQuantity(value: unknown): number {
  const quantity = Math.round(toNumber(value));
  return Math.min(MAX_QUANTITY, Math.max(1, quantity || 1));
}

function resolveSlug(input: { productSlug?: unknown; productId?: unknown; productName?: unknown; designData?: unknown }) {
  if (typeof input.productSlug === "string" && getProductBySlug(input.productSlug)) return input.productSlug;
  const designSlug = (input.designData as Record<string, unknown> | undefined)?.productSlug;
  if (typeof designSlug === "string" && getProductBySlug(designSlug)) return designSlug;
  const byId = products.find((product) => product.id === input.productId);
  if (byId) return byId.slug;
  const byName = products.find((product) => product.name === input.productName);
  return byName?.slug;
}

function isDataUrl(value: unknown) {
  return typeof value === "string" && value.startsWith("data:");
}

/** Her türlü (eski veya yeni) kaydı geçerli bir sepet kalemine çevirir; çevrilemeyen kalem atılır. */
function normalizeItem(raw: Record<string, unknown>): CartItem | null {
  if (raw.kind === "card") {
    const design = sanitizeCardDesign(raw.designData);
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : generateId(),
      kind: "card",
      productSlug: CARD_PRODUCT.slug,
      productId: CARD_PRODUCT.id,
      productName: CARD_PRODUCT.name,
      quantity: 1,
      unitPrice: calculateCardPrice(design.options),
      width: 0,
      height: 0,
      color: design.background,
      material: describeCardOptions(design.options),
      customText: design.fields.name || undefined,
      designData: design as unknown as Record<string, unknown>,
      designImage: typeof raw.designImage === "string" ? raw.designImage : undefined,
      designImageBack: typeof raw.designImageBack === "string" ? raw.designImageBack : undefined,
    };
  }

  const slug = resolveSlug(raw);
  const product = slug ? getProductBySlug(slug) : undefined;
  if (!product) return null;

  const width = toNumber(raw.width);
  const height = toNumber(raw.height);
  if (width <= 0 || height <= 0) return null;

  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : generateId(),
    productSlug: product.slug,
    productId: product.id,
    productName: product.name,
    quantity: clampQuantity(raw.quantity),
    unitPrice: calculateUnitPrice(product, width, height),
    width,
    height,
    color: typeof raw.color === "string" ? raw.color : undefined,
    material: typeof raw.material === "string" ? raw.material : undefined,
    customText: typeof raw.customText === "string" ? raw.customText : undefined,
    logoUrl: typeof raw.logoUrl === "string" ? raw.logoUrl : undefined,
    designData: raw.designData && typeof raw.designData === "object" ? (raw.designData as Record<string, unknown>) : undefined,
    designImage: typeof raw.designImage === "string" ? raw.designImage : undefined,
  };
}

/** Sepet kaleminin güncel katalog fiyatına göre tahmini birim fiyatı. */
export function getItemUnitPrice(item: CartItem): number {
  if (item.kind === "card") return calculateCardPrice(sanitizeCardDesign(item.designData).options);
  const product = getProductBySlug(item.productSlug);
  return product ? calculateUnitPrice(product, item.width, item.height) : item.unitPrice;
}

let quotaWarningShown = false;

/** localStorage dolu ya da kapalıysa uygulama çökmesin; sepet bu oturumda bellekte kalır. */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
      quotaWarningShown = false;
    } catch {
      if (!quotaWarningShown) {
        quotaWarningShown = true;
        toast.warning("Sepet tarayıcıya kaydedilemedi", {
          description: "Tarayıcı depolama alanı dolu. Sepetiniz bu sekme açık kaldığı sürece korunur.",
        });
      }
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      // yok sayılır
    }
  },
};

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (input) => {
        const item = normalizeItem({ ...input, id: generateId() });
        if (!item) return false;
        set((state) => ({ items: [...state.items, item] }));
        return true;
      },
      removeItem: (id) => {
        set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
      },
      updateQty: (id, quantity) => {
        set((state) => ({
          // Kartvizit paket olarak satılır; adedi sepetten değil tasarım ekranından değişir.
          items: state.items.map((item) => (item.id === id && item.kind !== "card" ? { ...item, quantity: clampQuantity(quantity) } : item)),
        }));
      },
      clearCart: () => set({ items: [] }),
      getTotalPrice: () => get().items.reduce((sum, item) => sum + getItemUnitPrice(item) * item.quantity, 0),
      getTotalItems: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
    }),
    {
      name: "branda-cart",
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      // Logo data URL'leri çok büyük olabildiği için saklanmaz; ön izleme görseli zaten küçültülmüştür.
      partialize: (state) => ({
        items: state.items.map((item) => (isDataUrl(item.logoUrl) ? { ...item, logoUrl: undefined } : item)),
      }),
      migrate: (persisted) => {
        const rawItems = (persisted as { items?: unknown } | null)?.items;
        const items = Array.isArray(rawItems)
          ? rawItems
              .map((raw) => (raw && typeof raw === "object" ? normalizeItem(raw as Record<string, unknown>) : null))
              .filter((item): item is CartItem => item !== null)
          : [];
        return { items };
      },
    }
  )
);
