import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, Lock, Unlock, X } from 'lucide-react';
import { getPublicOrigin, isLocalOnlyOrigin } from '../realtime/config';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';

interface QrInviteModalProps {
  open: boolean;
  onClose: () => void;
}

export const QrInviteModal: React.FC<QrInviteModalProps> = ({
  open,
  onClose,
}) => {
  const { snapshot, updateRoomSettings } = useMultiplayer();
  const { showToast } = useGame();
  const [qrUrl, setQrUrl] = useState<string>('');

  const code = snapshot?.room.code ?? '';
  const publicOrigin = getPublicOrigin();
  const isLocalHostQr = isLocalOnlyOrigin(publicOrigin);
  const joinLink = publicOrigin && code ? `${publicOrigin}/?join=${code}` : '';

  useEffect(() => {
    if (!open || !joinLink) return;
    QRCode.toDataURL(joinLink, {
      width: 280,
      margin: 1,
      color: { dark: '#091326', light: '#F4F7FB' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [open, joinLink]);

  if (!snapshot) return null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-[#040914]/82 p-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            onClick={(e) => e.stopPropagation()}
            className="stage-panel-cyan relative w-full max-w-md rounded-3xl p-6 text-center"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Жабу"
              className="absolute top-4 right-4 rounded-xl border border-white/10 bg-white/5 p-2 text-[#9BB0CE] hover:text-[#F4F7FB]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="text-xs font-bold tracking-[0.2em] text-[#10C5C7] uppercase">
              ҚАТЫСУШЫЛАРДЫ ШАҚЫРУ
            </div>
            <div className="font-broadcast mt-2 text-4xl font-black tracking-[0.18em] tabular-nums text-[#E9BC64]">
              {code.slice(0, 3)} {code.slice(3)}
            </div>

            {qrUrl && (
              <div className="mx-auto my-4 inline-block rounded-2xl bg-[#F4F7FB] p-3 shadow-xl">
                <img
                  src={qrUrl}
                  alt={`QR ${code}`}
                  className="h-48 w-48"
                />
              </div>
            )}

            <div className="mb-3 truncate rounded-xl border border-white/10 bg-[#091326]/70 px-3 py-2 text-xs text-[#9BB0CE]">
              {joinLink}
            </div>

            {isLocalHostQr && (
              <div className="mb-3 rounded-xl border border-[#E9BC64]/35 bg-[#E9BC64]/10 px-3 py-1.5 text-[11px] text-[#F6DFA4]">
                Назар аударыңыз: localhost мекенжайы телефоннан ашылмайды —
                публичный HTTPS сілтеме немесе Wi-Fi IP арқылы ашыңыз.
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(joinLink);
                  showToast('Сілтеме көшірілді', 'gold');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#10C5C7] px-4 py-2 text-xs font-extrabold text-[#091326]"
              >
                <Copy className="h-3.5 w-3.5" />
                Сілтемені көшіру
              </button>

              <button
                type="button"
                onClick={() =>
                  void updateRoomSettings({ joinOpen: !snapshot.room.joinOpen })
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold ${
                  snapshot.room.joinOpen
                    ? 'border-[#E9BC64]/45 bg-[#E9BC64]/15 text-[#E9BC64]'
                    : 'border-[#F25F5C]/45 bg-[#F25F5C]/15 text-[#FFD2D1]'
                }`}
              >
                {snapshot.room.joinOpen ? (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    Қосылуды жабу
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    Қосылуды ашу
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
