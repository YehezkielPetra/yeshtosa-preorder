import { useEffect, type ReactNode } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { EASE_OUT_EXPO } from "../lib/motion";

interface ModalDialogProps {
  open: boolean;
  title: string;
  description?: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalDialog({
  open,
  title,
  description,
  maxWidthClass = "max-w-lg",
  onClose,
  children,
}: ModalDialogProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--color-ink)]/40"
      />
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
        className={`relative z-10 flex max-h-[92vh] w-full flex-col rounded-t-[16px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] shadow-[0_8px_24px_rgba(31,27,22,0.12)] sm:rounded-[16px] ${maxWidthClass}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-hairline)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-[18px] leading-6 font-medium text-[var(--color-ink)]">{title}</h2>
            {description && (
              <p className="mt-1 text-[13px] leading-5 text-[var(--color-ink-muted)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-[var(--color-ink-secondary)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </motion.div>
    </div>
  );
}
