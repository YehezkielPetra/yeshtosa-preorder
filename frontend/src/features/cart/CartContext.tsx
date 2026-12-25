import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export interface CartBatchMeta {
  batchId: number;
  locationSlug: string;
  locationName: string;
  locationTimezone: string;
  locationTimezoneLabel: string;
  pickupAddress: string;
  shippingFlatFee: number;
  fulfillDate: string;
  orderDeadline: string;
  timeSlots: string[];
}

export interface CartItem {
  key: string;
  productId: number;
  productName: string;
  variantId: number;
  variantName: string;
  unitPrice: number;
  qty: number;
  maxRemaining: number;
  allowsCustomRequest: boolean;
  customRequest: string | null;
}

interface StoredCartState {
  batch: CartBatchMeta | null;
  items: CartItem[];
}

interface AddCartItemInput {
  batch: CartBatchMeta;
  productId: number;
  productName: string;
  variantId: number;
  variantName: string;
  unitPrice: number;
  qty: number;
  maxRemaining: number;
  allowsCustomRequest: boolean;
  customRequest?: string | null;
}

interface CartContextValue {
  batch: CartBatchMeta | null;
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  addItem: (input: AddCartItemInput) => { ok: boolean; error?: string };
  updateItemQty: (key: string, nextQty: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  getVariantQtyInCart: (variantId: number) => number;
}

const STORAGE_KEY = "yeshtosa_cart_v1";

function buildCartItemKey(variantId: number, customRequest?: string | null): string {
  const normalized = (customRequest ?? "").trim().toLowerCase();
  return `${variantId}::${normalized}`;
}

function loadInitialCart(): StoredCartState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { batch: null, items: [] };
    const parsed = JSON.parse(raw) as StoredCartState;
    if (!parsed || !Array.isArray(parsed.items)) {
      return { batch: null, items: [] };
    }
    return {
      batch: parsed.batch ?? null,
      items: parsed.items.filter((item) => item && item.qty > 0),
    };
  } catch {
    return { batch: null, items: [] };
  }
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StoredCartState>(() => loadInitialCart());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Abaikan jika storage diblokir mode privasi
    }
  }, [state]);

  const addItem = useCallback((input: AddCartItemInput): { ok: boolean; error?: string } => {
    const cleanedReq = input.allowsCustomRequest ? (input.customRequest ?? "").trim() : null;
    if (input.allowsCustomRequest && !cleanedReq) {
      return { ok: false, error: "Catatan request wajib diisi untuk Gogos Request" };
    }

    const key = buildCartItemKey(input.variantId, cleanedReq);
    let outcome: { ok: boolean; error?: string } = { ok: true };

    setState((prev) => {
      const sameBatch = prev.batch !== null && prev.batch.batchId === input.batch.batchId;
      const baseItems = sameBatch ? prev.items : [];

      const currentVariantTotal = baseItems
        .filter((item) => item.variantId === input.variantId)
        .reduce((acc, item) => acc + item.qty, 0);

      if (currentVariantTotal + input.qty > input.maxRemaining) {
        outcome = {
          ok: false,
          error: `Sisa kuota ${input.productName} ukuran ${input.variantName} tinggal ${input.maxRemaining} bungkus`,
        };
        return prev;
      }

      const existingIdx = baseItems.findIndex((item) => item.key === key);
      let nextItems: CartItem[];
      if (existingIdx >= 0) {
        nextItems = baseItems.map((item, idx) =>
          idx === existingIdx
            ? {
                ...item,
                qty: item.qty + input.qty,
                maxRemaining: input.maxRemaining,
                unitPrice: input.unitPrice,
              }
            : item,
        );
      } else {
        nextItems = [
          ...baseItems,
          {
            key,
            productId: input.productId,
            productName: input.productName,
            variantId: input.variantId,
            variantName: input.variantName,
            unitPrice: input.unitPrice,
            qty: input.qty,
            maxRemaining: input.maxRemaining,
            allowsCustomRequest: input.allowsCustomRequest,
            customRequest: cleanedReq,
          },
        ];
      }

      return { batch: input.batch, items: nextItems };
    });

    return outcome;
  }, []);

  const updateItemQty = useCallback((key: string, nextQty: number) => {
    setState((prev) => {
      const target = prev.items.find((item) => item.key === key);
      if (!target) return prev;

      if (nextQty <= 0) {
        const remainingItems = prev.items.filter((item) => item.key !== key);
        return {
          batch: remainingItems.length > 0 ? prev.batch : null,
          items: remainingItems,
        };
      }

      const otherLinesSameVariant = prev.items
        .filter((item) => item.variantId === target.variantId && item.key !== key)
        .reduce((acc, item) => acc + item.qty, 0);

      const maxForThisLine = Math.max(1, target.maxRemaining - otherLinesSameVariant);
      const clampedQty = Math.min(nextQty, maxForThisLine);

      return {
        batch: prev.batch,
        items: prev.items.map((item) =>
          item.key === key ? { ...item, qty: clampedQty } : item,
        ),
      };
    });
  }, []);

  const removeItem = useCallback((key: string) => {
    setState((prev) => {
      const remainingItems = prev.items.filter((item) => item.key !== key);
      return {
        batch: remainingItems.length > 0 ? prev.batch : null,
        items: remainingItems,
      };
    });
  }, []);

  const clearCart = useCallback(() => {
    setState({ batch: null, items: [] });
  }, []);

  const getVariantQtyInCart = useCallback(
    (variantId: number) =>
      state.items
        .filter((item) => item.variantId === variantId)
        .reduce((acc, item) => acc + item.qty, 0),
    [state.items],
  );

  const totalItems = useMemo(
    () => state.items.reduce((acc, item) => acc + item.qty, 0),
    [state.items],
  );
  const subtotal = useMemo(
    () => state.items.reduce((acc, item) => acc + item.unitPrice * item.qty, 0),
    [state.items],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      batch: state.batch,
      items: state.items,
      totalItems,
      subtotal,
      addItem,
      updateItemQty,
      removeItem,
      clearCart,
      getVariantQtyInCart,
    }),
    [state.batch, state.items, totalItems, subtotal, addItem, updateItemQty, removeItem, clearCart, getVariantQtyInCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart harus dipakai di dalam CartProvider");
  }
  return ctx;
}
