import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'gold';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Растау',
  cancelLabel = 'Бас тарту',
  tone = 'gold',
  onConfirm,
  onCancel,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#040914]/80 p-4 backdrop-blur-md"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            className="stage-panel relative w-full max-w-md rounded-2xl p-6 sm:p-7"
          >
            <button
              type="button"
              onClick={onCancel}
              aria-label="Жабу"
              className="absolute top-4 right-4 rounded-lg p-1.5 text-[#9BB0CE] transition hover:bg-white/10 hover:text-[#F4F7FB]"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-4 flex items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                  tone === 'danger'
                    ? 'border-[#F25F5C]/40 bg-[#F25F5C]/15 text-[#F25F5C]'
                    : 'border-[#E9BC64]/40 bg-[#E9BC64]/15 text-[#E9BC64]'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h3 className="font-broadcast text-lg font-bold text-[#F4F7FB]">
                {title}
              </h3>
            </div>

            <p className="mb-6 text-sm leading-relaxed text-[#C2D1E5]">
              {description}
            </p>

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-[#F4F7FB] transition hover:bg-white/10"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className={`rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                  tone === 'danger'
                    ? 'bg-[#F25F5C] text-white hover:bg-[#ff7370]'
                    : 'bg-[#E9BC64] text-[#091326] hover:bg-[#f2cc7c]'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
