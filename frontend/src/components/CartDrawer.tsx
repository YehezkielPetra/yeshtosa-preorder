import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { RegionBadge } from "./RegionBadge";
import { useCart } from "../features/cart/CartContext";
import { formatRupiah } from "../lib/format";
import { EASE_OUT_EXPO, PRESS_TAP } from "../lib/motion";
import { formatDateOnlyId } from "../lib/timezone";

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function CartDrawer({ open, onClose }: CartDrawerProps) {
  const navigate = useNavigate();
  const { batch, items, totalItems, subtotal, updateItemQty, removeItem, clearCart } = useCart();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  function handleProceedCheckout() {
    onClose();
    navigate("/checkout");
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang belanja"
        >
          {/* Staging the focus: redupkan latar belakang */}
          <motion.button
            type="button"
            aria-label="Tutup keranjang"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={onClose}
            className="fixed inset-0 bg-[var(--color-ink)]/40"
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--color-hairline-strong)] bg-[var(--color-card)] shadow-[0_8px_24px_rgba(31,27,22,0.14)]"
          >
            {/* Header drawer */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-hairline)] px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-[18px] leading-6 font-medium text-[var(--color-ink)]">
                  Keranjang
                </h2>
                {batch && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <RegionBadge
                      name={batch.locationName}
                      timezoneLabel={batch.locationTimezoneLabel}
                      active
                    />
                    <span className="text-[12px] text-[var(--color-ink-muted)]">
                      {formatDateOnlyId(batch.fulfillDate)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Tutup keranjang"
                onClick={onClose}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-[var(--color-ink-secondary)] transition-colors duration-150 hover:bg-[var(--color-raised)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {/* Daftar item */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <ShoppingBag
                    className="h-6 w-6 text-[var(--color-ink-muted)]"
                    strokeWidth={1.5}
                  />
                  <p className="mt-3 text-[15px] font-medium text-[var(--color-ink)]">
                    Keranjang masih kosong
                  </p>
                  <p className="mt-1 max-w-xs text-[13px] leading-5 text-[var(--color-ink-secondary)]">
                    Pilih rasa dan ukuran gogos yang Anda inginkan dari katalog.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--color-hairline)]">
                  {items.map((item) => (
                    <div key={item.key} className="py-4 first:pt-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[14px] leading-5 font-medium text-[var(--color-ink)]">
                            {item.productName} · {item.variantName}
                          </p>
                          <p className="mt-0.5 font-mono text-[13px] text-[var(--color-ink-muted)] tabular-nums">
                            {formatRupiah(item.unitPrice)} / bungkus
                          </p>
                          {item.customRequest && (
                            <p className="mt-1.5 rounded-[6px] border border-[var(--color-hairline)] bg-[var(--color-bg)] px-2.5 py-1.5 text-[12px] leading-4 text-[var(--color-ink-secondary)]">
                              Request: {item.customRequest}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus ${item.productName} ${item.variantName}`}
                          onClick={() => removeItem(item.key)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-[var(--color-ink-muted)] transition-colors duration-150 hover:bg-[var(--color-negative-soft)] hover:text-[var(--color-negative)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="inline-flex items-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)]">
                          <button
                            type="button"
                            aria-label="Kurangi jumlah"
                            onClick={() => updateItemQty(item.key, item.qty - 1)}
                            className="flex h-11 w-11 items-center justify-center text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-raised)]"
                          >
                            <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                          <span className="min-w-9 text-center font-mono text-[14px] font-medium text-[var(--color-ink)] tabular-nums">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            aria-label="Tambah jumlah"
                            onClick={() => updateItemQty(item.key, item.qty + 1)}
                            className="flex h-11 w-11 items-center justify-center text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-raised)]"
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                        </div>

                        <span className="font-mono text-[14px] font-medium text-[var(--color-ink)] tabular-nums">
                          {formatRupiah(item.unitPrice * item.qty)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer subtotal + tombol checkout */}
            {items.length > 0 && (
              <div className="border-t border-[var(--color-hairline)] bg-[var(--color-bg)] px-5 py-4">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] text-[var(--color-ink-secondary)]">
                    Subtotal ({totalItems} bungkus)
                  </span>
                  {/* Secondary action: angka total berubah halus */}
                  <motion.span
                    key={subtotal}
                    initial={{ opacity: 0.5, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="font-mono text-[18px] font-medium text-[var(--color-ink)] tabular-nums"
                  >
                    {formatRupiah(subtotal)}
                  </motion.span>
                </div>
                <p className="mt-1 text-[12px] leading-4 text-[var(--color-ink-muted)]">
                  Ongkir dihitung di halaman checkout jika memilih diantar
                </p>

                <div className="mt-4 flex flex-col gap-2">
                  <motion.button
                    type="button"
                    whileTap={PRESS_TAP}
                    onClick={handleProceedCheckout}
                    className="flex min-h-12 w-full items-center justify-center rounded-[10px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)]"
                  >
                    Lanjut ke checkout
                  </motion.button>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="min-h-10 w-full rounded-[8px] text-[13px] text-[var(--color-ink-muted)] transition-colors duration-150 hover:text-[var(--color-ink)]"
                  >
                    Kosongkan keranjang
                  </button>
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
