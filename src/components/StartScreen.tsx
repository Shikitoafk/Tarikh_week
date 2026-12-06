import React from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Play,
  Radio,
  RotateCcw,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useFullscreen } from '../hooks/useFullscreen';
import {
  loadSavedHostBackup,
  useMultiplayer,
} from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import { OrnamentDivider, ShanyrakHalo } from './KazakhOrnament';

export const StartScreen: React.FC = () => {
  const {
    state,
    dispatch,
    isProjector,
    savedSession,
    openProjectorWindow,
    setRulesOpen,
    showToast,
  } = useGame();
  const { resumeHostBackup } = useMultiplayer();
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const hostBackup = loadSavedHostBackup();

  const hasResumableGame =
    Boolean(savedSession) &&
    (savedSession!.screen === 'game' ||
      savedSession!.usedQuestionIds.length > 0);

  const handleResume = () => {
    if (!savedSession) return;
    dispatch({
      type: 'RESUME_SAVED_GAME',
      state: { ...savedSession, screen: 'game' },
    });
    showToast('Сақталған ойын жалғастырылды', 'gold');
  };

  const handleResumeHostRoom = async () => {
    const ok = await resumeHostBackup();
    if (!ok) {
      showToast('Бөлме сессиясы аяқталған', 'danger');
    } else {
      showToast('Онлайн бөлме қалпына келтірілді', 'gold');
    }
  };

  return (
    <div className="relative z-20 flex min-h-screen flex-col justify-between px-4 py-5 sm:px-8 sm:py-7">
      {/* Top Utility Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.22em] text-[#9BB0CE] uppercase">
          <span className="inline-block h-2 w-2 rounded-full bg-[#10C5C7] shadow-[0_0_10px_#10C5C7]" />
          <span>Интеллектуалды телевизиялық викторина</span>
        </div>

        {!isProjector && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => dispatch({ type: 'TOGGLE_SOUND' })}
              title="Дыбысты қосу/өшіру"
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/70 px-3 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#F4F7FB]"
            >
              {state.soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#10C5C7]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#9BB0CE]" />
              )}
              <span className="hidden sm:inline">
                {state.soundEnabled ? 'Дыбыс: Қосулы' : 'Дыбыс: Өшірулі'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => dispatch({ type: 'TOGGLE_SIMPLIFIED_EFFECTS' })}
              title="Жеңілдетілген эффектілер"
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                state.simplifiedEffects
                  ? 'border-[#E9BC64]/60 bg-[#E9BC64]/15 text-[#E9BC64]'
                  : 'border-white/12 bg-[#162640]/70 text-[#D6E2F3] hover:border-white/25'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span className="hidden md:inline">Жеңіл режим</span>
            </button>

            <button
              type="button"
              onClick={openProjectorWindow}
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/70 px-3 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#10C5C7]"
            >
              <MonitorPlay className="h-4 w-4 text-[#10C5C7]" />
              <span className="hidden sm:inline">Проектор терезесі</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Толық экран"
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/70 px-3 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#F4F7FB]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-[#10C5C7]" />
              ) : (
                <Maximize2 className="h-4 w-4 text-[#10C5C7]" />
              )}
            </button>
          </div>
        )}
      </header>

      {/* Main Hero Centerpiece */}
      <main className="relative mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center py-8 text-center">
        {/* Background Shanyrak architectural halo */}
        <ShanyrakHalo className="pointer-events-none absolute top-1/2 left-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 opacity-40 sm:h-[520px] sm:w-[520px]" />

        <motion.div
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 flex w-full flex-col items-center"
        >
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#E9BC64]/35 bg-[#162640]/75 px-4 py-1.5 text-xs font-bold tracking-[0.22em] text-[#E9BC64] uppercase shadow-sm">
            Қазақстан ұстаздарына арналған зияткерлік шоу
          </div>

          <h1 className="font-display gold-shimmer-text text-6xl font-bold tracking-[0.06em] drop-shadow-[0_10px_35px_rgba(233,188,100,0.22)] sm:text-8xl md:text-[7.5rem] md:leading-none">
            ЗЕРДЕ
          </h1>

          <OrnamentDivider className="my-5 w-64 sm:w-96" tone="gold" />

          <p className="font-broadcast text-lg font-medium tracking-[0.18em] text-[#F4F7FB] uppercase sm:text-2xl">
            Білім мен логика сайысы
          </p>

          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#9BB0CE] sm:text-base">
            Бес іргелі бағыт · елу бірегей сұрақ · екі динамикалық ойын форматы
          </p>

          {!isProjector ? (
            <div className="mt-9 flex w-full max-w-md flex-col items-center justify-center gap-3.5 sm:max-w-none sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => dispatch({ type: 'NAVIGATE', screen: 'setup' })}
                className="group relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-[#10C5C7] via-[#1ad5d7] to-[#10C5C7] px-8 py-4 font-broadcast text-base font-extrabold tracking-wider text-[#091326] shadow-[0_12px_36px_-8px_rgba(16,197,199,0.65)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_42px_-6px_rgba(16,197,199,0.8)] sm:w-auto sm:min-w-[230px]"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>ОЙЫНДЫ БАСТАУ</span>
              </button>

              <button
                type="button"
                onClick={() => dispatch({ type: 'NAVIGATE', screen: 'join' })}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#10C5C7]/60 bg-[#10C5C7]/14 px-7 py-4 font-broadcast text-base font-bold tracking-wider text-[#10C5C7] transition hover:-translate-y-0.5 hover:bg-[#10C5C7]/24 sm:w-auto sm:min-w-[220px]"
              >
                <Smartphone className="h-5 w-5" />
                <span>ОЙЫНҒА ҚОСЫЛУ</span>
              </button>

              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#E9BC64]/45 bg-[#162640]/80 px-7 py-4 font-broadcast text-base font-bold tracking-wider text-[#F4F7FB] transition hover:-translate-y-0.5 hover:border-[#E9BC64] hover:bg-[#1D3254] sm:w-auto sm:min-w-[180px]"
              >
                <BookOpen className="h-5 w-5 text-[#E9BC64]" />
                <span>ЕРЕЖЕЛЕР</span>
              </button>
            </div>
          ) : (
            <div className="mt-8 rounded-full border border-[#10C5C7]/40 bg-[#162640]/80 px-6 py-2.5 text-sm font-semibold text-[#10C5C7]">
              Проектор экраны · Жүргізушінің ойынды бастауын күтуде
            </div>
          )}

          {/* Resume Hosted Online Room Banner */}
          {!isProjector && hostBackup && (
            <div className="stage-panel-cyan mt-6 flex w-full max-w-xl flex-col items-start justify-between gap-3 rounded-2xl px-5 py-3.5 text-left sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#10C5C7] uppercase">
                  <Radio className="h-3.5 w-3.5" />
                  Онлайн ойын бөлмесі ашық (#{hostBackup.code})
                </div>
                <div className="mt-0.5 text-xs text-[#C8D6EA]">
                  Жүргізуші ретінде бөлмеге қайта қосылуға болады.
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleResumeHostRoom()}
                className="shrink-0 rounded-xl bg-[#10C5C7] px-4 py-2 text-xs font-extrabold text-[#091326] transition hover:bg-[#27dcde]"
              >
                БӨЛМЕГЕ ОРАЛУ
              </button>
            </div>
          )}

          {/* Resume Saved Game Banner */}
          {!isProjector && hasResumableGame && savedSession && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="stage-panel mt-7 flex w-full max-w-xl flex-col items-start justify-between gap-4 rounded-2xl px-5 py-4 text-left sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#E9BC64] uppercase">
                  <RotateCcw className="h-3.5 w-3.5" />
                  Алдыңғы ойын сақталған
                </div>
                <div className="mt-1 text-sm font-semibold text-[#F4F7FB]">
                  {savedSession.mode === 'topics' ? '«Тақырыптар»' : '«Брейн-ринг»'} ·{' '}
                  {savedSession.teams.length} команда ·{' '}
                  <span className="tabular-nums text-[#10C5C7]">
                    {savedSession.usedQuestionIds.length} / {savedSession.questions.length}
                  </span>{' '}
                  сұрақ ойналды
                </div>
              </div>

              <div className="flex w-full shrink-0 gap-2 sm:w-auto">
                <button
                  type="button"
                  onClick={handleResume}
                  className="flex-1 rounded-xl bg-[#E9BC64] px-4 py-2 text-xs font-extrabold tracking-wide text-[#091326] transition hover:bg-[#f4ce7e] sm:flex-initial"
                >
                  ЖАЛҒАСТЫРУ
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'NAVIGATE', screen: 'setup' })}
                  className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:bg-white/10 sm:flex-initial"
                >
                  ЖАҢА ОЙЫН
                </button>
              </div>
            </motion.div>
          )}
        </motion.div>
      </main>

      {/* Bottom category strip */}
      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/10 pt-4 text-xs font-medium text-[#9BB0CE]">
        <span>Дүниежүзі тарихы</span>
        <span className="text-[#E9BC64]/60">•</span>
        <span>География</span>
        <span className="text-[#E9BC64]/60">•</span>
        <span>Қазақстан тарихы</span>
        <span className="text-[#E9BC64]/60">•</span>
        <span>Құқық</span>
        <span className="text-[#E9BC64]/60">•</span>
        <span>Тәуелсіз Қазақстан</span>
      </footer>
    </div>
  );
};
