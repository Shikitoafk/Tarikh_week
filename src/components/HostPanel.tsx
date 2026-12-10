import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Film,
  History,
  Laptop,
  Lock,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  Undo2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  DEFAULT_TEAM_PRESETS,
  MAX_TEAMS,
  MIN_TEAMS,
  TEAM_COLOR_PALETTE,
  TEAM_EMBLEMS,
} from '../data/questions';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { fetchOrganizerQuestionBank } from '../realtime/wsTransport';
import { useGame } from '../store/GameContext';
import type { CategoryId, Question, QuestionVideoMedia, Team } from '../types/game';
import { soundEngine } from '../utils/sound';
import { getEmbedSrc, parseVideoInputUrl } from '../utils/video';
import {
  exportGameBackupJson,
  exportGameResultsJson,
  exportQuestionsJson,
  parseImportedBackupJson,
  parseImportedQuestionsJson,
  saveManualSessionSnapshot,
} from '../utils/storage';
import { ConfirmDialog } from './ConfirmDialog';
import { TeamEmblemIcon } from './TeamEmblemIcon';

type TabKey = 'control' | 'teams' | 'players' | 'questions' | 'storage';

interface HostPanelProps {
  open: boolean;
  onClose: () => void;
  onRequestFinishGame: () => void;
  onSwitchToOffline?: () => void;
}

export const HostPanel: React.FC<HostPanelProps> = ({
  open,
  onClose,
  onRequestFinishGame,
  onSwitchToOffline,
}) => {
  const {
    state,
    dispatch,
    openProjectorWindow,
    refreshSavedSession,
    showToast,
  } = useGame();
  const {
    snapshot,
    liveTimerRemaining,
    openProjectorForRoom,
    updateRoomSettings,
    addTeam,
    updateTeam,
    removeTeam,
    assignParticipantTeam,
    controlTimer,
    updateQuestionMedia,
    uploadQuestionVideo,
    revealAnswer,
    hideAnswer,
    undoLastScore,
    manualAdjustScore,
    startNextRound,
    closeRoom,
  } = useMultiplayer();

  const isMp = Boolean(snapshot);
  const [tab, setTab] = useState<TabKey>('control');
  const [catFilter, setCatFilter] = useState<CategoryId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'used' | 'unused'>(
    'all',
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    hint: string;
    question: string;
    answer: string;
  }>({ hint: '', question: '', answer: '' });
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmDeleteTeam, setConfirmDeleteTeam] = useState<Team | null>(
    null,
  );
  const [videoEditId, setVideoEditId] = useState<string | null>(null);
  const [videoUrlDraft, setVideoUrlDraft] = useState('');
  const [videoDraftError, setVideoDraftError] = useState<string | null>(null);
  const [videoUploading, setVideoUploading] = useState(false);

  const questionsFileInputRef = useRef<HTMLInputElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const hostVideoFileInputRef = useRef<HTMLInputElement | null>(null);

  const teams = snapshot ? snapshot.teams : state.teams;
  const participants = snapshot?.participants ?? [];
  const players = participants.filter((p) => p.role === 'PLAYER');

  const activeQuestionId = snapshot
    ? snapshot.session.activeQuestionId
    : state.activeQuestionId;

  const activeMpQuestion =
    snapshot && activeQuestionId
      ? snapshot.questions.find((q) => q.id === activeQuestionId) ?? null
      : null;

  const activeLocalQuestion =
    !snapshot && state.activeQuestionId
      ? state.questions.find((q) => q.id === state.activeQuestionId) ?? null
      : null;

  const activeQuestion = activeMpQuestion || activeLocalQuestion;
  const activeSecretAnswer = activeMpQuestion
    ? activeMpQuestion.answer ?? activeMpQuestion.revealedAnswer ?? ''
    : activeLocalQuestion?.answer ?? '';
  const activeSecretExplanation = activeMpQuestion
    ? activeMpQuestion.explanation ?? activeMpQuestion.revealedExplanation ?? ''
    : activeLocalQuestion?.explanation ?? '';

  const isAnswerRevealed = activeMpQuestion
    ? activeMpQuestion.isAnswerRevealed
    : state.isAnswerRevealed;

  const timerRunning = snapshot
    ? snapshot.session.timerIsRunning
    : state.timer.isRunning;
  const timerRemaining = snapshot
    ? liveTimerRemaining
    : state.timer.remaining;

  const historyList = snapshot
    ? snapshot.scoreEvents.map((ev) => ({
        id: ev.id,
        note: ev.note,
        timestamp: ev.createdAt,
      }))
    : state.history.map((h) => ({
        id: h.id,
        note: h.note,
        timestamp: h.timestamp,
      }));

  const usedSet = new Set(
    snapshot
      ? snapshot.questions.filter((q) => q.isUsed).map((q) => q.id)
      : state.usedQuestionIds,
  );

  const displayQuestions: Question[] = snapshot
    ? snapshot.questions.map((q) => ({
        id: q.id,
        category: q.category,
        type: q.type,
        fallback: q.fallback,
        hint: q.hint,
        question: q.question,
        answer: q.answer ?? q.revealedAnswer ?? '—',
        ...(q.video ? { video: q.video } : {}),
        ...(q.explanation ?? q.revealedExplanation
          ? {
              explanation: q.explanation ?? q.revealedExplanation ?? undefined,
            }
          : {}),
        ...(q.revealedImage ? { answerImage: q.revealedImage } : {}),
        points: 10 as const,
      }))
    : state.questions;

  const filteredQuestions = displayQuestions.filter((q) => {
    if (catFilter !== 'all' && q.category !== catFilter) return false;
    if (statusFilter === 'used' && !usedSet.has(q.id)) return false;
    if (statusFilter === 'unused' && usedSet.has(q.id)) return false;
    return true;
  });

  const handleStartEdit = (q: Question) => {
    setEditingId(q.id);
    setEditDraft({
      hint: q.hint,
      question: q.question,
      answer: q.answer,
    });
  };

  const handleSaveEdit = (qId: string) => {
    dispatch({
      type: 'UPDATE_QUESTION',
      questionId: qId,
      patch: editDraft,
    });
    setEditingId(null);
    showToast(`${qId} сұрағы жаңартылды`, 'gold');
  };

  const handleSaveQuestionVideo = async (
    q: Question,
    video: QuestionVideoMedia,
  ) => {
    if (isMp) {
      await updateQuestionMedia(q.id, { video });
    } else {
      dispatch({
        type: 'UPDATE_QUESTION_MEDIA',
        questionId: q.id,
        patch: { video },
      });
    }
    setVideoEditId(null);
    showToast(`${q.id} видеоүзіндісі сақталды`, 'gold');
  };

  const handleApplyJokerAlternative = async (q: Question) => {
    if (!q.fallback) return;
    const patch = { ...q.fallback, video: null };
    if (isMp) {
      await updateQuestionMedia(q.id, patch);
    } else {
      dispatch({
        type: 'UPDATE_QUESTION_MEDIA',
        questionId: q.id,
        patch,
      });
    }
    showToast('Сұрақ «костюм түсі» нұсқасына ауыстырылды', 'gold');
  };

  const handleHostVideoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    q: Question,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVideoDraftError(null);
    if (isMp) {
      setVideoUploading(true);
      try {
        const res = await uploadQuestionVideo(file);
        await handleSaveQuestionVideo(q, {
          sourceKind: 'file',
          src: res.url,
          title: q.video?.title || file.name,
          fallbackNote: q.video?.fallbackNote,
          ready: true,
        });
      } catch (err) {
        setVideoDraftError((err as Error).message);
      } finally {
        setVideoUploading(false);
      }
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    await handleSaveQuestionVideo(q, {
      sourceKind: 'file',
      src: objectUrl,
      title: q.video?.title || file.name,
      fallbackNote: q.video?.fallbackNote,
      ready: true,
    });
  };

  const handleTeamUpdate = (
    team: Team,
    idx: number,
    patch: Partial<Team>,
  ) => {
    if (isMp) {
      void updateTeam(team.id, {
        name: patch.name,
        color: patch.color,
        emblem: patch.emblem,
      });
      return;
    }
    const next = state.teams.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    dispatch({ type: 'UPDATE_TEAMS', teams: next });
  };

  const handleAddTeam = async () => {
    if (teams.length >= MAX_TEAMS) return;
    const preset = DEFAULT_TEAM_PRESETS[teams.length] ?? {
      name: `${teams.length + 1}-команда`,
      color: TEAM_COLOR_PALETTE[teams.length % TEAM_COLOR_PALETTE.length],
      emblem: 'sun' as const,
    };
    if (isMp) {
      try {
        await addTeam(preset);
        showToast(`«${preset.name}» командасы қосылды`);
      } catch (err) {
        showToast((err as Error).message, 'danger');
      }
      return;
    }
    const next: Team[] = [
      ...state.teams,
      {
        id: `team_${Date.now().toString(36)}`,
        name: preset.name,
        color: preset.color,
        emblem: preset.emblem,
        score: 0,
      },
    ];
    dispatch({ type: 'UPDATE_TEAMS', teams: next });
    showToast(`«${preset.name}» командасы қосылды`);
  };

  const handleConfirmDeleteTeam = async () => {
    if (!confirmDeleteTeam) return;
    const target = confirmDeleteTeam;
    setConfirmDeleteTeam(null);

    if (isMp) {
      try {
        await removeTeam(target.id);
        showToast(`«${target.name}» командасы өшірілді`);
      } catch (err) {
        showToast((err as Error).message, 'danger');
      }
      return;
    }

    const next = state.teams.filter((t) => t.id !== target.id);
    dispatch({ type: 'UPDATE_TEAMS', teams: next });
    showToast(`«${target.name}» командасы жойылды`);
  };

  const handleQuestionsFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseImportedQuestionsJson(text);
    if (!res.valid) {
      setImportError(res.error);
      showToast(res.error, 'danger');
      return;
    }
    setImportError(null);
    dispatch({ type: 'IMPORT_QUESTIONS', questions: res.questions });
    showToast(`${res.questions.length} сұрақ сәтті импортталды`, 'gold');
  };

  const handleBackupFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseImportedBackupJson(text);
    if (!res.valid) {
      setImportError(res.error);
      showToast(res.error, 'danger');
      return;
    }
    setImportError(null);
    dispatch({ type: 'RESTORE_BACKUP_STATE', state: res.state });
    showToast('Сақталған ойын күйі қалпына келтірілді', 'gold');
  };

  const lastHistory = historyList[historyList.length - 1];

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Play }> = [
    { key: 'control', label: 'Басқару', icon: Play },
    { key: 'teams', label: 'Командалар', icon: Users },
    ...(isMp
      ? [{ key: 'players' as const, label: 'Қатысушылар', icon: Radio }]
      : []),
    { key: 'questions', label: 'Сұрақтар', icon: Database },
    { key: 'storage', label: 'Сақтау', icon: Save },
  ];

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[85] flex justify-end bg-[#040914]/75 backdrop-blur-sm"
            onClick={onClose}
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              onClick={(e) => e.stopPropagation()}
              aria-label="Жүргізуші панелі"
              className="flex h-full w-full max-w-2xl flex-col border-l border-[#10C5C7]/30 bg-[#091326] shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <div className="text-[11px] font-bold tracking-[0.2em] text-[#10C5C7] uppercase">
                    ЗЕРДЕ · БАСҚАРУ ПУЛЬТІ
                    {snapshot ? ` · #${snapshot.room.code}` : ''}
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#F4F7FB]">
                    Жүргізуші панелі
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Жабу"
                  className="rounded-xl border border-white/12 bg-white/5 p-2 text-[#9BB0CE] transition hover:bg-white/10 hover:text-[#F4F7FB]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Navigation Tabs */}
              <div
                className={`grid gap-1 border-b border-white/10 bg-[#0D1A33] p-2 ${
                  tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
                }`}
              >
                {tabs.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTab(item.key)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-bold transition ${
                        active
                          ? 'bg-[#10C5C7] text-[#091326]'
                          : 'text-[#B5C6DD] hover:bg-white/5 hover:text-[#F4F7FB]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-5">
                {/* TAB 1: LIVE CONTROL */}
                {tab === 'control' && (
                  <div className="space-y-5">
                    <div className="rounded-2xl border border-[#10C5C7]/35 bg-[#162640]/80 p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold tracking-wider text-[#10C5C7] uppercase">
                          Ағымдағы сұрақ (жүргізуші көрінісі)
                        </span>
                        {activeQuestion && (
                          <span className="font-broadcast text-xs font-bold text-[#E9BC64]">
                            #{activeQuestion.id}
                          </span>
                        )}
                      </div>

                      {activeQuestion ? (
                        <div className="space-y-3">
                          <p className="text-sm font-semibold text-[#F4F7FB]">
                            {activeQuestion.question}
                          </p>
                          <div className="rounded-xl border border-[#E9BC64]/35 bg-[#091326]/80 p-3">
                            <div className="text-[10px] font-bold tracking-wider text-[#E9BC64] uppercase">
                              Жасырын жауап (тек сізге көрінеді):
                            </div>
                            <div className="mt-1 text-sm font-bold text-[#F4F7FB]">
                              {activeSecretAnswer}
                            </div>
                            {activeSecretExplanation && (
                              <div className="mt-1 text-xs leading-relaxed text-[#9BB0CE]">
                                {activeSecretExplanation}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (isMp) {
                                  if (isAnswerRevealed) void hideAnswer();
                                  else void revealAnswer();
                                  return;
                                }
                                if (!isAnswerRevealed && state.soundEnabled) {
                                  soundEngine.playAnswerReveal();
                                }
                                dispatch({ type: 'TOGGLE_ANSWER' });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E9BC64] px-4 py-2 text-xs font-extrabold text-[#091326]"
                            >
                              {isAnswerRevealed ? (
                                <>
                                  <EyeOff className="h-4 w-4" />
                                  Экрандағы жауапты жасыру
                                </>
                              ) : (
                                <>
                                  <Eye className="h-4 w-4" />
                                  Экранда жауапты көрсету
                                </>
                              )}
                            </button>

                            {timerRunning ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isMp) void controlTimer('pause');
                                  else dispatch({ type: 'TIMER_PAUSE' });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-[#F4F7FB]"
                              >
                                <Pause className="h-4 w-4" />
                                Таймерді кідірту ({timerRemaining}с)
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isMp) void controlTimer('start');
                                  else dispatch({ type: 'TIMER_START' });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#10C5C7]/50 bg-[#10C5C7]/15 px-3.5 py-2 text-xs font-bold text-[#10C5C7]"
                              >
                                <Play className="h-4 w-4" />
                                Таймерді бастау ({timerRemaining}с)
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                if (isMp) void controlTimer('reset');
                                else dispatch({ type: 'TIMER_RESET' });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#D6E2F3]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Қайта бастау
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-[#9BB0CE]">
                          Қазір ашық сұрақ жоқ. Тақтадан кез келген карточканы таңдаңыз.
                        </p>
                      )}
                    </div>

                    {/* Undo Action */}
                    <div className="rounded-2xl border border-white/10 bg-[#162640]/60 p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold tracking-wider text-[#9BB0CE] uppercase">
                          Соңғы әрекетті болдырмау
                        </span>
                        <span className="text-xs text-[#9BB0CE] tabular-nums">
                          Тарих: {historyList.length} жазба
                        </span>
                      </div>
                      <p className="mb-3 text-xs text-[#C7D6EA]">
                        {lastHistory
                          ? `Соңғы әрекет: ${lastHistory.note}`
                          : 'Әзірге болдырмайтын әрекет жоқ.'}
                      </p>
                      <button
                        type="button"
                        disabled={historyList.length === 0}
                        onClick={() => {
                          if (isMp) {
                            void undoLastScore().then(() =>
                              showToast('Соңғы әрекет болдырылмады'),
                            );
                          } else {
                            dispatch({ type: 'UNDO_LAST_ACTION' });
                            showToast('Соңғы әрекет болдырылмады');
                          }
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-4 py-2 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/25 disabled:opacity-40"
                      >
                        <Undo2 className="h-4 w-4" />
                        Соңғы әрекетті болдырмау
                      </button>
                    </div>

                    {/* Projector + Round + Finish */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (snapshot) openProjectorForRoom(snapshot.room.code);
                          else openProjectorWindow();
                        }}
                        className="flex items-center justify-center gap-2 rounded-2xl border border-[#10C5C7]/45 bg-[#10C5C7]/12 px-4 py-3.5 text-xs font-bold text-[#10C5C7] transition hover:bg-[#10C5C7]/22"
                      >
                        <MonitorPlay className="h-4 w-4" />
                        Проектор терезесін ашу
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isMp) {
                            void startNextRound(true).then(() => {
                              onClose();
                              showToast('Келесі тур басталды', 'gold');
                            });
                          } else {
                            dispatch({
                              type: 'START_NEXT_ROUND',
                              keepScores: true,
                            });
                            onClose();
                            showToast('Келесі тур басталды', 'gold');
                          }
                        }}
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-4 py-3.5 text-xs font-bold text-[#F4F7FB] transition hover:bg-white/10"
                      >
                        <RotateCcw className="h-4 w-4 text-[#E9BC64]" />
                        2-турды бастау (ұпай сақталады)
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequestFinishGame();
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#E9BC64] to-[#f4ce7e] px-5 py-3.5 font-broadcast text-sm font-extrabold text-[#091326] shadow-lg transition hover:brightness-105"
                    >
                      <Trophy className="h-4 w-4" />
                      ОЙЫНДЫ АЯҚТАУ ЖӘНЕ ЖЕҢІМПАЗДЫ АШУ
                    </button>

                    {isMp && onSwitchToOffline && (
                      <div className="rounded-2xl border border-[#E9BC64]/30 bg-[#091326]/70 p-4">
                        <div className="text-xs font-bold text-[#E9BC64]">
                          Интернет байланысы өшсе (резерв)
                        </div>
                        <p className="mt-1 text-xs text-[#9BB0CE]">
                          Командаларды, ұпайларды және ойналған сұрақтарды сақтап, викторинаны тек ноутбукпен жалғастыру.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSwitchToOffline();
                          }}
                          className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-4 py-2 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/25"
                        >
                          <Laptop className="h-4 w-4" />
                          Офлайн режимге көшіру (резерв)
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: TEAMS (2..12) & SCORE ADJUSTMENT & HISTORY */}
                {tab === 'teams' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-broadcast text-sm font-bold text-[#F4F7FB]">
                        Командалар мен балдар ({teams.length}/{MAX_TEAMS})
                      </h3>
                      <button
                        type="button"
                        disabled={teams.length >= MAX_TEAMS}
                        onClick={() => void handleAddTeam()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#10C5C7] px-3 py-1.5 text-xs font-extrabold text-[#091326] disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Команда қосу
                      </button>
                    </div>

                    <div className="space-y-3">
                      {teams.map((team, idx) => {
                        const memberCount = isMp
                          ? players.filter((p) => p.teamId === team.id).length
                          : 0;
                        const canDelete =
                          teams.length > MIN_TEAMS && (!isMp || memberCount === 0);

                        return (
                          <div
                            key={team.id}
                            className="rounded-2xl border border-white/10 bg-[#162640]/70 p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <input
                                  type="color"
                                  value={team.color}
                                  onChange={(e) =>
                                    handleTeamUpdate(team, idx, {
                                      color: e.target.value,
                                    })
                                  }
                                  aria-label={`${team.name} түсі`}
                                  className="h-8 w-8 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent"
                                />

                                <select
                                  value={team.emblem ?? 'sun'}
                                  onChange={(e) =>
                                    handleTeamUpdate(team, idx, {
                                      emblem: e.target.value as Team['emblem'],
                                    })
                                  }
                                  aria-label={`${team.name} эмблемасы`}
                                  className="rounded-lg border border-white/12 bg-[#091326] px-2 py-1.5 text-xs text-[#E9BC64]"
                                >
                                  {TEAM_EMBLEMS.map((emb) => (
                                    <option key={emb.id} value={emb.id}>
                                      {emb.label}
                                    </option>
                                  ))}
                                </select>

                                <input
                                  type="text"
                                  value={team.name}
                                  maxLength={28}
                                  onChange={(e) =>
                                    handleTeamUpdate(team, idx, {
                                      name: e.target.value,
                                    })
                                  }
                                  className="min-w-0 flex-1 rounded-xl border border-white/12 bg-[#091326]/75 px-3 py-2 text-sm font-bold text-[#F4F7FB] focus:border-[#10C5C7] focus:outline-none"
                                />
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isMp) {
                                      void manualAdjustScore(team.id, -10);
                                    } else {
                                      dispatch({
                                        type: 'MANUAL_ADJUST_SCORE',
                                        teamId: team.id,
                                        delta: -10,
                                      });
                                    }
                                  }}
                                  className="rounded-lg border border-white/12 bg-[#091326]/80 px-2.5 py-1.5 font-broadcast text-xs font-bold text-[#FFD2D1] hover:border-[#F25F5C]"
                                >
                                  -10
                                </button>
                                <span className="min-w-[54px] text-center font-broadcast text-lg font-extrabold tabular-nums text-[#E9BC64]">
                                  {team.score}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isMp) {
                                      void manualAdjustScore(team.id, 10);
                                    } else {
                                      dispatch({
                                        type: 'MANUAL_ADJUST_SCORE',
                                        teamId: team.id,
                                        delta: 10,
                                      });
                                    }
                                  }}
                                  className="rounded-lg border border-[#10C5C7]/40 bg-[#10C5C7]/15 px-2.5 py-1.5 font-broadcast text-xs font-bold text-[#10C5C7] hover:bg-[#10C5C7] hover:text-[#091326]"
                                >
                                  +10
                                </button>
                                {teams.length > MIN_TEAMS && (
                                  <button
                                    type="button"
                                    disabled={!canDelete}
                                    onClick={() => setConfirmDeleteTeam(team)}
                                    title={
                                      canDelete
                                        ? 'Команданы өшіру'
                                        : 'Тек қатысушысы жоқ бос команданы өшіруге болады'
                                    }
                                    className="ml-1 rounded-lg p-1.5 text-[#9BB0CE] hover:bg-[#F25F5C]/15 hover:text-[#F25F5C] disabled:cursor-not-allowed disabled:opacity-30"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                            {isMp && (
                              <div className="mt-2 flex items-center gap-2 text-[11px] text-[#9BB0CE]">
                                <TeamEmblemIcon
                                  emblem={team.emblem}
                                  color={team.color}
                                  className="h-3.5 w-3.5"
                                />
                                <span>{memberCount} қатысушы</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Score History Log */}
                    <div>
                      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold tracking-wider text-[#9BB0CE] uppercase">
                        <History className="h-4 w-4 text-[#10C5C7]" />
                        Есептеу тарихы
                      </div>
                      {historyList.length === 0 ? (
                        <div className="rounded-xl border border-white/8 bg-[#091326]/60 p-4 text-xs text-[#9BB0CE]">
                          Әзірге ешқандай ұпай жазбасы жоқ.
                        </div>
                      ) : (
                        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                          {[...historyList].reverse().map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#091326]/70 px-3 py-2 text-xs"
                            >
                              <span className="text-[#D6E2F3]">
                                {entry.note}
                              </span>
                              <span className="shrink-0 font-broadcast text-[11px] font-bold tabular-nums text-[#9BB0CE]">
                                {new Date(entry.timestamp).toLocaleTimeString(
                                  'kk-KZ',
                                  {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  },
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3 (MULTIPLAYER): PARTICIPANTS & ROOM CONTROLS */}
                {tab === 'players' && snapshot && (
                  <div className="space-y-5">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() =>
                          void updateRoomSettings({
                            joinOpen: !snapshot.room.joinOpen,
                          })
                        }
                        className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold ${
                          snapshot.room.joinOpen
                            ? 'border-[#10C5C7]/50 bg-[#10C5C7]/15 text-[#10C5C7]'
                            : 'border-[#F25F5C]/50 bg-[#F25F5C]/15 text-[#FFD2D1]'
                        }`}
                      >
                        {snapshot.room.joinOpen ? (
                          <>
                            <Unlock className="h-4 w-4" />
                            Қосылу: АШЫҚ
                          </>
                        ) : (
                          <>
                            <Lock className="h-4 w-4" />
                            Қосылу: ЖАБЫҚ
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void updateRoomSettings({
                            assignmentMode:
                              snapshot.room.assignmentMode === 'free'
                                ? 'host'
                                : 'free',
                          })
                        }
                        className="rounded-xl border border-white/15 bg-[#162640] px-4 py-3 text-xs font-bold text-[#F4F7FB]"
                      >
                        {snapshot.room.assignmentMode === 'free'
                          ? 'Команда: Еркін таңдау'
                          : 'Команда: Жүргізуші бөледі'}
                      </button>
                    </div>

                    <div>
                      <h3 className="mb-2.5 font-broadcast text-xs font-bold tracking-wider text-[#9BB0CE] uppercase">
                        Қосылған қатысушылар ({players.length})
                      </h3>

                      {players.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-[#091326]/65 p-4 text-xs text-[#9BB0CE]">
                          Әзірге ойыншылар қосылмады. Бөлме коды: #{snapshot.room.code}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {players.map((player) => (
                            <div
                              key={player.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#162640]/70 px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    player.isOnline
                                      ? 'bg-[#2DD4A0]'
                                      : 'bg-[#6E84A5]'
                                  }`}
                                />
                                <span className="font-bold text-[#F4F7FB]">
                                  {player.name}
                                </span>
                              </div>

                              <select
                                value={player.teamId ?? ''}
                                onChange={(e) =>
                                  void assignParticipantTeam(
                                    player.id,
                                    e.target.value || null,
                                  )
                                }
                                aria-label={`${player.name} командасы`}
                                className="rounded-lg border border-white/15 bg-[#091326] px-2.5 py-1.5 text-xs font-semibold text-[#10C5C7]"
                              >
                                <option value="">Командасыз</option>
                                {teams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        void closeRoom().then(() => {
                          onClose();
                          dispatch({ type: 'NAVIGATE', screen: 'start' });
                          showToast('Бөлме толығымен жабылды');
                        });
                      }}
                      className="w-full rounded-xl border border-[#F25F5C]/50 bg-[#F25F5C]/12 py-3 text-xs font-bold text-[#FFD2D1] transition hover:bg-[#F25F5C]/20"
                    >
                      Бөлмені толық жабу және тазарту
                    </button>
                  </div>
                )}

                {/* TAB 4: QUESTIONS VIEW / EDIT / IMPORT / EXPORT */}
                {tab === 'questions' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            exportQuestionsJson(displayQuestions);
                            showToast('Сұрақтар JSON файлына экспортталды');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#10C5C7]/45 bg-[#10C5C7]/12 px-3 py-2 text-xs font-bold text-[#10C5C7]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          JSON экспорт
                        </button>

                        {!isMp && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                questionsFileInputRef.current?.click()
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-[#F4F7FB]"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              JSON импорт
                            </button>
                            <input
                              ref={questionsFileInputRef}
                              type="file"
                              accept=".json,application/json"
                              className="hidden"
                              onChange={handleQuestionsFileChange}
                            />
                          </>
                        )}
                      </div>

                      {!isMp && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const questions = await fetchOrganizerQuestionBank();
                              dispatch({ type: 'RESET_DEFAULT_QUESTIONS', questions });
                              showToast('Бастапқы сұрақтар қалпына келтірілді', 'gold');
                            } catch {
                              showToast('Бастапқы сұрақтарды қалпына келтіру үшін JSON файлын импорттаңыз.', 'danger');
                            }
                          }}
                          className="text-xs font-semibold text-[#E9BC64] underline-offset-2 hover:underline"
                        >
                          Әдепкі 50 сұрақты қайтару
                        </button>
                      )}
                    </div>

                    {importError && (
                      <div className="rounded-xl border border-[#F25F5C]/45 bg-[#F25F5C]/12 p-3 text-xs text-[#FFD2D1]">
                        {importError}
                      </div>
                    )}

                    {/* Filters */}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select
                        value={catFilter}
                        onChange={(e) =>
                          setCatFilter(e.target.value as CategoryId | 'all')
                        }
                        aria-label="Санат сүзгісі"
                        className="rounded-xl border border-white/12 bg-[#162640] px-3 py-2 text-xs font-semibold text-[#F4F7FB]"
                      >
                        <option value="all">Барлық санаттар</option>
                        {CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>

                      <select
                        value={statusFilter}
                        onChange={(e) =>
                          setStatusFilter(
                            e.target.value as 'all' | 'used' | 'unused',
                          )
                        }
                        aria-label="Күй сүзгісі"
                        className="rounded-xl border border-white/12 bg-[#162640] px-3 py-2 text-xs font-semibold text-[#F4F7FB]"
                      >
                        <option value="all">
                          Барлығы ({displayQuestions.length})
                        </option>
                        <option value="used">Ойналған ({usedSet.size})</option>
                        <option value="unused">
                          Қалған ({displayQuestions.length - usedSet.size})
                        </option>
                      </select>
                    </div>

                    {/* Question List */}
                    <div className="space-y-2.5">
                      {filteredQuestions.map((q) => {
                        const isUsed = usedSet.has(q.id);
                        const isEditing = editingId === q.id;
                        const isVideoType = q.type === 'video';
                        const isVideoReady = Boolean(q.video?.src?.trim());
                        const isEditingVideo = videoEditId === q.id;
                        const cat = CATEGORIES.find((c) => c.id === q.category);

                        return (
                          <div
                            key={q.id}
                            className={`rounded-2xl border p-3.5 ${
                              isUsed
                                ? 'border-white/8 bg-[#0D1A33]/65 opacity-75'
                                : 'border-white/12 bg-[#162640]/65'
                            }`}
                          >
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-broadcast text-xs font-extrabold text-[#E9BC64]">
                                  {q.id}
                                </span>
                                <span className="text-[11px] text-[#9BB0CE]">
                                  {cat?.title}
                                </span>
                                {isVideoType && (
                                  <>
                                    <span className="inline-flex items-center gap-1 rounded bg-[#10C5C7]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#10C5C7]">
                                      <Film className="h-3 w-3" />
                                      ВИДЕО
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        isVideoReady
                                          ? 'bg-[#2DD4A0]/20 text-[#2DD4A0]'
                                          : 'bg-[#E9BC64]/20 text-[#E9BC64]'
                                      }`}
                                    >
                                      {isVideoReady
                                        ? 'Видео дайын'
                                        : 'Видео жүктелмеген'}
                                    </span>
                                  </>
                                )}
                                {isUsed && (
                                  <span className="rounded bg-[#10C5C7]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#10C5C7]">
                                    Ойналды
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                {isVideoType && !isEditing && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVideoEditId(
                                        isEditingVideo ? null : q.id,
                                      );
                                      setVideoUrlDraft(getEmbedSrc(q.video) || q.video?.src || '');
                                      setVideoDraftError(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#10C5C7]/40 bg-[#10C5C7]/10 px-2 py-1 text-[11px] font-semibold text-[#10C5C7] hover:bg-[#10C5C7]/20"
                                  >
                                    <Film className="h-3.5 w-3.5" />
                                    Видео баптау
                                  </button>
                                )}

                                {!isMp && !isEditing && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(q)}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#9BB0CE] hover:bg-white/10 hover:text-[#F4F7FB]"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    Өңдеу
                                  </button>
                                )}
                              </div>
                            </div>

                            {isEditingVideo && (
                              <div className="my-2.5 space-y-2 rounded-xl border border-[#10C5C7]/35 bg-[#091326]/90 p-3">
                                {q.video?.fallbackNote && (
                                  <p className="text-[11px] leading-relaxed text-[#E9BC64]">
                                    {q.video.fallbackNote}
                                  </p>
                                )}
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={videoUploading}
                                    onClick={() =>
                                      hostVideoFileInputRef.current?.click()
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#10C5C7] px-3 py-1.5 text-[11px] font-extrabold text-[#091326] disabled:opacity-50"
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    {videoUploading
                                      ? 'Жүктелуде...'
                                      : 'Файл жүктеу (MP4/WebM)'}
                                  </button>
                                  <input
                                    ref={hostVideoFileInputRef}
                                    type="file"
                                    accept="video/mp4,video/webm,video/quicktime"
                                    className="hidden"
                                    onChange={(e) =>
                                      void handleHostVideoFileChange(e, q)
                                    }
                                  />

                                  {q.fallback && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleApplyJokerAlternative(q)
                                      }
                                      className="rounded-lg border border-[#E9BC64]/50 bg-[#E9BC64]/12 px-3 py-1.5 text-[11px] font-bold text-[#E9BC64]"
                                    >
                                      «Костюм түсі» нұсқасына ауыстыру
                                    </button>
                                  )}
                                </div>

                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    value={videoUrlDraft}
                                    onChange={(e) =>
                                      setVideoUrlDraft(e.target.value)
                                    }
                                    placeholder="https://youtube.com/... немесе /videos/clip.mp4"
                                    className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#162640] px-2.5 py-1.5 text-xs text-[#F4F7FB]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const parsed =
                                        parseVideoInputUrl(videoUrlDraft);
                                      if (!parsed.valid) {
                                        setVideoDraftError(parsed.error);
                                        return;
                                      }
                                      setVideoDraftError(null);
                                      void handleSaveQuestionVideo(q, {
                                        sourceKind: parsed.sourceKind,
                                        src: parsed.normalizedSrc,
                                        startSeconds: parsed.startSeconds,
                                        endSeconds: parsed.endSeconds,
                                        title: q.video?.title,
                                        fallbackNote: q.video?.fallbackNote,
                                        ready: true,
                                      });
                                    }}
                                    className="rounded-lg border border-[#10C5C7]/60 bg-[#10C5C7]/15 px-3 py-1.5 text-xs font-extrabold text-[#10C5C7]"
                                  >
                                    Сақтау
                                  </button>
                                </div>
                                {videoDraftError && (
                                  <div className="text-[11px] text-[#FFD2D1]">
                                    {videoDraftError}
                                  </div>
                                )}
                              </div>
                            )}

                            {isEditing ? (
                              <div className="mt-2 space-y-2">
                                <input
                                  type="text"
                                  value={editDraft.hint}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      hint: e.target.value,
                                    }))
                                  }
                                  placeholder="Тірек сөз / ассоциация"
                                  className="w-full rounded-lg border border-white/15 bg-[#091326] px-3 py-1.5 text-xs text-[#F4F7FB]"
                                />
                                <textarea
                                  rows={2}
                                  value={editDraft.question}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      question: e.target.value,
                                    }))
                                  }
                                  placeholder="Сұрақ мәтіні"
                                  className="w-full rounded-lg border border-white/15 bg-[#091326] px-3 py-1.5 text-xs text-[#F4F7FB]"
                                />
                                <input
                                  type="text"
                                  value={editDraft.answer}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      answer: e.target.value,
                                    }))
                                  }
                                  placeholder="Дұрыс жауап"
                                  className="w-full rounded-lg border border-white/15 bg-[#091326] px-3 py-1.5 text-xs text-[#F4F7FB]"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(null)}
                                    className="rounded-lg border border-white/15 px-3 py-1 text-xs text-[#C7D6EA]"
                                  >
                                    Болдырмау
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(q.id)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#10C5C7] px-3 py-1 text-xs font-extrabold text-[#091326]"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Сақтау
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {q.hint && (
                                  <div className="font-broadcast text-[11px] font-bold tracking-wider text-[#E9BC64]">
                                    {q.hint}
                                  </div>
                                )}
                                <div className="mt-1 text-xs font-semibold text-[#F4F7FB]">
                                  {q.question}
                                </div>
                                <div className="mt-1 text-xs text-[#10C5C7]">
                                  Жауабы: {q.answer}
                                </div>
                                {q.explanation && (
                                  <div className="mt-1 text-[11px] leading-relaxed text-[#9BB0CE]">
                                    {q.explanation}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 5: SAVE / RESTORE / EXPORT RESULTS */}
                {tab === 'storage' && (
                  <div className="space-y-4">
                    {!isMp && (
                      <>
                        <div className="rounded-2xl border border-white/10 bg-[#162640]/70 p-4">
                          <h3 className="font-broadcast text-sm font-bold text-[#F4F7FB]">
                            Браузер жадына сақтау
                          </h3>
                          <p className="mt-1 text-xs text-[#9BB0CE]">
                            Ойын барысы автоматты түрде сақталады, бірақ маңызды сәтте қолмен бақылау нүктесін жасауға болады.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              saveManualSessionSnapshot(state);
                              refreshSavedSession();
                              showToast('Ойын күйі сәтті сақталды', 'gold');
                            }}
                            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#10C5C7] px-4 py-2 text-xs font-extrabold text-[#091326]"
                          >
                            <Save className="h-4 w-4" />
                            Қазір сақтау
                          </button>
                        </div>

                        <div className="rounded-2xl border border-white/10 bg-[#162640]/70 p-4">
                          <h3 className="font-broadcast text-sm font-bold text-[#F4F7FB]">
                            Толық ойын көшірмесі (JSON)
                          </h3>
                          <div className="mt-3 flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                exportGameBackupJson(state);
                                showToast('Ойын көшірмесі жүктелді');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#10C5C7]/45 bg-[#10C5C7]/12 px-4 py-2 text-xs font-bold text-[#10C5C7]"
                            >
                              <Download className="h-4 w-4" />
                              Көшірме жүктеу
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                backupFileInputRef.current?.click()
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-[#F4F7FB]"
                            >
                              <Upload className="h-4 w-4" />
                              Көшірмеден қалпына келтіру
                            </button>
                            <input
                              ref={backupFileInputRef}
                              type="file"
                              accept=".json,application/json"
                              className="hidden"
                              onChange={handleBackupFileChange}
                            />
                          </div>
                        </div>
                      </>
                    )}

                    <div className="rounded-2xl border border-[#E9BC64]/35 bg-[#162640]/70 p-4">
                      <h3 className="font-broadcast text-sm font-bold text-[#E9BC64]">
                        Ойын нәтижелерінің есебі
                      </h3>
                      <p className="mt-1 text-xs text-[#9BB0CE]">
                        Командалар рейтингі, санат статистикасы және ұпай тарихын JSON түрінде сақтау.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (snapshot) {
                            const synthState = {
                              ...state,
                              mode: snapshot.room.mode,
                              roundNumber: snapshot.room.roundNumber,
                              teams: snapshot.teams,
                              questions: displayQuestions,
                              usedQuestionIds: Array.from(usedSet),
                              questionOutcomes: Object.fromEntries(
                                snapshot.questions
                                  .filter((q) => q.isUsed)
                                  .map((q) => [
                                    q.id,
                                    {
                                      questionId: q.id,
                                      awardedTeamId: q.awardedTeamId,
                                      pointsAwarded: (q.awardedTeamId
                                        ? 10
                                        : 0) as 0 | 10,
                                      timestamp: Date.now(),
                                    },
                                  ]),
                              ),
                              history: snapshot.scoreEvents.map((ev) => ({
                                id: ev.id,
                                timestamp: ev.createdAt,
                                type:
                                  ev.eventType === 'question_award'
                                    ? ('question_award' as const)
                                    : ev.eventType === 'question_no_points'
                                      ? ('question_no_points' as const)
                                      : ('manual_adjust' as const),
                                questionId: ev.questionId ?? undefined,
                                teamId: ev.teamId ?? undefined,
                                delta: ev.delta,
                                note: ev.note,
                                undoPayload: { previousTeamScores: {} },
                              })),
                            };
                            exportGameResultsJson(synthState);
                          } else {
                            exportGameResultsJson(state);
                          }
                          showToast('Нәтижелер есебі жүктелді', 'gold');
                        }}
                        className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#E9BC64] px-4 py-2 text-xs font-extrabold text-[#091326]"
                      >
                        <Download className="h-4 w-4" />
                        Нәтижелерді JSON экспорттау
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(confirmDeleteTeam)}
        title="Команданы өшіру"
        description={`«${confirmDeleteTeam?.name ?? ''}» командасын өшіргіңіз келетініне сенімдісіз бе?`}
        confirmLabel="Өшіру"
        tone="danger"
        onCancel={() => setConfirmDeleteTeam(null)}
        onConfirm={() => void handleConfirmDeleteTeam()}
      />
    </>
  );
};
