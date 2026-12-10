import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Clock,
  Grid3X3,
  Play,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { DEFAULT_TEAM_PRESETS, MAX_TEAMS, MIN_TEAMS, TEAM_COLOR_PALETTE } from '../data/questions';
import { STATIC_QUESTIONS } from '../data/staticQuestions';
import { useGame } from '../store/GameContext';
import type { GameMode, TimerDuration } from '../types/game';
import { OrnamentDivider } from './KazakhOrnament';

const TIMER_OPTIONS: TimerDuration[] = [30, 45, 60];
const TEAM_COUNTS = Array.from({ length: MAX_TEAMS - MIN_TEAMS + 1 }, (_, index) => MIN_TEAMS + index);

export const SetupScreen: React.FC = () => {
  const { state, dispatch, showToast } = useGame();

  const [mode, setMode] = useState<GameMode>(state.mode);
  const [teamCount, setTeamCount] = useState<number>(
    Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, state.teams.length)),
  );
  const [teamDrafts, setTeamDrafts] = useState<
    Array<{ name: string; color: string }>
  >(() =>
    DEFAULT_TEAM_PRESETS.map((preset, idx) => ({
      name: state.teams[idx]?.name ?? preset.name,
      color: state.teams[idx]?.color ?? preset.color,
    })),
  );
  const [timerDuration, setTimerDuration] = useState<TimerDuration>(
    state.timer.duration || 45,
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(state.soundEnabled);
  const [simplifiedEffects, setSimplifiedEffects] = useState<boolean>(
    state.simplifiedEffects,
  );

  const visibleTeams = teamDrafts.slice(0, teamCount);

  const updateDraft = (
    idx: number,
    patch: Partial<{ name: string; color: string }>,
  ) => {
    setTeamDrafts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({
      type: 'START_NEW_GAME',
      payload: {
        mode,
        teams: visibleTeams,
        timerDuration,
        soundEnabled,
        simplifiedEffects,
        questions: STATIC_QUESTIONS,
      },
    });
    showToast(
      mode === 'topics'
        ? '«Тақырыптар» ойыны басталды'
        : '«Брейн-ринг» ойыны басталды',
      'gold',
    );
  };

  return (
    <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-4 py-6 sm:px-8 sm:py-10">
      <motion.form
        onSubmit={handleStart}
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="stage-panel-cyan rounded-3xl p-5 sm:p-8 lg:p-10"
      >
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => dispatch({ type: 'NAVIGATE', screen: 'start' })}
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-bold text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#F4F7FB]"
          >
            <ArrowLeft className="h-4 w-4" />
            Басты бетке
          </button>

          <div className="text-right">
            <div className="text-xs font-bold tracking-[0.2em] text-[#10C5C7] uppercase">
              ЗЕРДЕ · ОЙЫН БАПТАУЫ
            </div>
            <h1 className="font-display text-2xl font-bold text-[#F4F7FB] sm:text-3xl">
              Сайыс параметрлерін таңдаңыз
            </h1>
          </div>
        </div>

        <OrnamentDivider className="my-6" tone="gold" />

        <div className="grid gap-7 lg:grid-cols-12">
          {/* Left column: Mode + Timer + Sound */}
          <div className="space-y-6 lg:col-span-5">
            {/* Game mode selector */}
            <div>
              <label className="mb-3 block text-xs font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                Ойын режимі
              </label>
              <div className="grid gap-3">
                <button
                  type="button"
                  onClick={() => setMode('topics')}
                  className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition ${
                    mode === 'topics'
                      ? 'border-[#10C5C7] bg-[#10C5C7]/15 shadow-[0_0_24px_-8px_rgba(16,197,199,0.5)]'
                      : 'border-white/10 bg-[#091326]/65 hover:border-white/25'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      mode === 'topics'
                        ? 'bg-[#10C5C7] text-[#091326]'
                        : 'bg-white/10 text-[#10C5C7]'
                    }`}
                  >
                    <Grid3X3 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-broadcast text-base font-bold text-[#F4F7FB]">
                      №1 · «Тақырыптар»
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#B6C7DE]">
                      5 санат × 10 карточка. Командалар тақырыпты өздері таңдайды. Әр карточка — 10 балл.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('brainring')}
                  className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition ${
                    mode === 'brainring'
                      ? 'border-[#E9BC64] bg-[#E9BC64]/15 shadow-[0_0_24px_-8px_rgba(233,188,100,0.45)]'
                      : 'border-white/10 bg-[#091326]/65 hover:border-white/25'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      mode === 'brainring'
                        ? 'bg-[#E9BC64] text-[#091326]'
                        : 'bg-white/10 text-[#E9BC64]'
                    }`}
                  >
                    <Zap className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-broadcast text-base font-bold text-[#F4F7FB]">
                      №2 · «Брейн-ринг»
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#B6C7DE]">
                      50 сұрақ кездейсоқ ретпен қайталанбай шығады. Жылдамдық пен шапшаң жауап сайысы.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Timer duration */}
            <div>
              <label className="mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                <Clock className="h-4 w-4 text-[#10C5C7]" />
                Сұрақ уақыты (әдепкі — 45 сек)
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {TIMER_OPTIONS.map((sec) => {
                  const active = timerDuration === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTimerDuration(sec)}
                      className={`rounded-xl border py-3 font-broadcast text-base font-bold tabular-nums transition ${
                        active
                          ? 'border-[#10C5C7] bg-[#10C5C7] text-[#091326] shadow-[0_6px_20px_-6px_rgba(16,197,199,0.65)]'
                          : 'border-white/12 bg-[#091326]/70 text-[#D6E2F3] hover:border-white/30'
                      }`}
                    >
                      {sec} сек
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sound & Motion toggles */}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                  soundEnabled
                    ? 'border-[#10C5C7]/60 bg-[#10C5C7]/12 text-[#F4F7FB]'
                    : 'border-white/12 bg-[#091326]/65 text-[#9BB0CE]'
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-bold">
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-[#10C5C7]" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                  Дыбыс эффектілері
                </span>
                <span className="text-[11px] font-bold uppercase">
                  {soundEnabled ? 'Қосулы' : 'Өшірулі'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSimplifiedEffects((v) => !v)}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                  simplifiedEffects
                    ? 'border-[#E9BC64]/60 bg-[#E9BC64]/12 text-[#E9BC64]'
                    : 'border-white/12 bg-[#091326]/65 text-[#9BB0CE]'
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-bold">
                  <Sparkles className="h-4 w-4" />
                  Жеңіл анимация
                </span>
                <span className="text-[11px] font-bold uppercase">
                  {simplifiedEffects ? 'Қосулы' : 'Өшірулі'}
                </span>
              </button>
            </div>
          </div>

          {/* Teams */}
          <div className="lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                <Users className="h-4 w-4 text-[#E9BC64]" />
                Командалар саны ({MIN_TEAMS} – {MAX_TEAMS})
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {TEAM_COUNTS.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setTeamCount(num)}
                    className={`h-9 w-9 rounded-xl border font-broadcast text-sm font-bold tabular-nums transition ${
                      teamCount === num
                        ? 'border-[#E9BC64] bg-[#E9BC64] text-[#091326]'
                        : 'border-white/12 bg-[#091326]/70 text-[#D6E2F3] hover:border-white/30'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {visibleTeams.map((team, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-white/12 bg-[#091326]/75 p-4 transition focus-within:border-[#10C5C7]/70"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="font-broadcast text-[11px] font-bold tracking-wider text-[#9BB0CE] uppercase">
                      {idx + 1}-команда
                    </span>
                    <span
                      className="h-2.5 w-8 rounded-full"
                      style={{ backgroundColor: team.color }}
                    />
                  </div>

                  <input
                    type="text"
                    value={team.name}
                    maxLength={28}
                    onChange={(e) => updateDraft(idx, { name: e.target.value })}
                    placeholder={`${idx + 1}-команда атауы`}
                    className="w-full rounded-xl border border-white/12 bg-[#162640]/85 px-3.5 py-2.5 text-sm font-semibold text-[#F4F7FB] placeholder:text-[#6E84A5] focus:border-[#10C5C7] focus:outline-none"
                  />

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {TEAM_COLOR_PALETTE.map((hex) => {
                      const selected = team.color === hex;
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateDraft(idx, { color: hex })}
                          aria-label={`Түс ${hex}`}
                          className={`h-6 w-6 rounded-full border-2 transition ${
                            selected
                              ? 'scale-110 border-white shadow-[0_0_10px_rgba(255,255,255,0.55)]'
                              : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Submit */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6">
          <div className="text-xs text-[#9BB0CE]">
            Барлығы <strong className="text-[#F4F7FB]">{STATIC_QUESTIONS.length}</strong> сұрақ · Әр дұрыс жауап <strong className="text-[#E9BC64]">10 балл</strong>
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#10C5C7] to-[#1fdadc] px-8 py-3.5 font-broadcast text-base font-extrabold tracking-wider text-[#091326] shadow-[0_12px_32px_-8px_rgba(16,197,199,0.7)] transition hover:-translate-y-0.5 sm:w-auto"
          >
            <Play className="h-5 w-5 fill-current" />
            <span>ОЙЫНДЫ БАСТАУ</span>
          </button>
        </div>
      </motion.form>
    </div>
  );
};
