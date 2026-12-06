import React from 'react';
import { motion } from 'framer-motion';
import { BellRing, CheckCircle2, Slash, XCircle } from 'lucide-react';
import type { Team } from '../types/game';

interface BuzzAlertBannerProps {
  team: Team;
  participantName?: string | null;
  isHost: boolean;
  onAccept?: () => void;
  onReject?: () => void;
  onNoPoints?: () => void;
  disabled?: boolean;
}

export const BuzzAlertBanner: React.FC<BuzzAlertBannerProps> = ({
  team,
  participantName,
  isHost,
  onAccept,
  onReject,
  onNoPoints,
  disabled = false,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: -10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="mt-4 overflow-hidden rounded-2xl border-2 border-[#E9BC64] bg-gradient-to-r from-[#E9BC64]/20 via-[#1D3254]/95 to-[#10C5C7]/15 p-4 shadow-[0_0_36px_-6px_rgba(233,188,100,0.55)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 shadow-inner"
            style={{ backgroundColor: `${team.color}33` }}
          >
            <BellRing className="h-5 w-5 text-[#E9BC64]" />
          </div>
          <div>
            <div className="font-broadcast text-xs font-extrabold tracking-[0.16em] text-[#E9BC64] uppercase">
              БІРІНШІ БОЛЫП ЖАУАП БЕРДІ — {team.name}
            </div>
            {participantName && (
              <div className="mt-0.5 text-xs font-semibold text-[#D6E2F3]">
                Қатысушы: <span className="text-[#F4F7FB]">{participantName}</span>
              </div>
            )}
          </div>
        </div>

        {isHost && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={onAccept}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2DD4A0] px-4 py-2 text-xs font-extrabold text-[#091326] transition hover:bg-[#49e3b3] disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              Дұрыс (+10 балл)
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onReject}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F25F5C]/55 bg-[#F25F5C]/15 px-3.5 py-2 text-xs font-bold text-[#FFD2D1] transition hover:bg-[#F25F5C]/25 disabled:opacity-45"
            >
              <XCircle className="h-4 w-4" />
              Қате · Басқаларға рұқсат
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onNoPoints}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:bg-white/10 disabled:opacity-45"
            >
              <Slash className="h-3.5 w-3.5" />
              Баллсыз
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
};
