import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Grid3X3,
  Laptop,
  Minus,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_TEAM_COUNT,
  DEFAULT_TEAM_PRESETS,
  MAX_TEAMS,
  MIN_TEAMS,
  TEAM_COLOR_PALETTE,
  TEAM_EMBLEMS,
  validateQuestionBank,
} from '../data/questions';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { fetchOrganizerQuestionBank, fetchOrganizerSettings, HttpApiError } from '../realtime/wsTransport';
import { useGame } from '../store/GameContext';
import type { GameMode, Question, TeamEmblemId, TimerDuration } from '../types/game';
import type { AssignmentMode } from '../types/multiplayer';
import { OrnamentDivider } from './KazakhOrnament';
import { TeamEmblemIcon } from './TeamEmblemIcon';

const TIMER_OPTIONS: TimerDuration[] = [30, 45, 60];

interface TeamDraft {
  name: string;
  color: string;
  emblem: TeamEmblemId;
}

function buildInitialDrafts(existingTeams: Array<{ name: string; color: string; emblem?: TeamEmblemId }>): TeamDraft[] {
  return Array.from({ length: MAX_TEAMS }, (_, idx) => {
    const preset = DEFAULT_TEAM_PRESETS[idx];
    const existing = existingTeams[idx];
    return {
      name: existing?.name ?? preset.name,
      color: existing?.color ?? preset.color,
      emblem: existing?.emblem ?? preset.emblem,
    };
  });
}

export const TeamManagerScreen: React.FC = () => {
  const { state, dispatch, showToast } = useGame();
  const { createRoom } = useMultiplayer();

  const [mode, setMode] = useState<GameMode>(state.mode);
  const [teamCount, setTeamCount] = useState<number>(
    Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, DEFAULT_TEAM_COUNT)),
  );
  const [teamDrafts, setTeamDrafts] = useState<TeamDraft[]>(() =>
    buildInitialDrafts(state.teams),
  );
  const [timerDuration, setTimerDuration] = useState<TimerDuration>(
    state.timer.duration || 45,
  );
  const [assignmentMode, setAssignmentMode] = useState<AssignmentMode>('free');
  const [allowLateJoin, setAllowLateJoin] = useState<boolean>(true);
  const [teamTargetSize, setTeamTargetSize] = useState<number>(2);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(state.soundEnabled);
  const [simplifiedEffects, setSimplifiedEffects] = useState<boolean>(
    state.simplifiedEffects,
  );
  const [creating, setCreating] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [keyRequired, setKeyRequired] = useState(false);
  const [organizerKey, setOrganizerKey] = useState('');
  const [offlineBank, setOfflineBank] = useState<Question[] | null>(null);

  useEffect(() => {
    let active = true;
    void fetchOrganizerSettings().then((settings) => {
      if (active) setKeyRequired(Boolean(settings.organizerKeyRequired));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const visibleTeams = teamDrafts.slice(0, teamCount);

  const updateDraft = (idx: number, patch: Partial<TeamDraft>) => {
    setTeamDrafts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveTeamAt = (idx: number) => {
    if (teamCount <= MIN_TEAMS) return;
    setTeamDrafts((prev) => {
      const next = [...prev];
      const [removed] = next.splice(idx, 1);
      next.push(removed);
      return next;
    });
    setTeamCount((c) => Math.max(MIN_TEAMS, c - 1));
  };

  const handleAddTeam = () => {
    if (teamCount >= MAX_TEAMS) return;
    setTeamCount((c) => Math.min(MAX_TEAMS, c + 1));
  };

  const handleCreateOnlineRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setErrorText(null);
    setCreating(true);
    try {
      dispatch({ type: 'TOGGLE_SOUND', enabled: soundEnabled });
      dispatch({ type: 'TOGGLE_SIMPLIFIED_EFFECTS', enabled: simplifiedEffects });

      const snap = await createRoom({
        hostName: 'Жүргізуші',
        mode,
        timerDuration,
        assignmentMode,
        allowLateJoin,
        teamTargetSize,
        teams: visibleTeams,
        organizerKey,
      });
      showToast(`Бөлме ашылды · Код: ${snap.room.code}`, 'gold');
    } catch (err) {
      if (err instanceof HttpApiError && err.code?.startsWith('ORGANIZER_KEY_')) {
        setKeyRequired(true);
      }
      const msg = (err as Error).message || 'Бөлме құру мүмкін болмады.';
      setErrorText(msg);
      showToast(msg, 'danger');
    } finally {
      setCreating(false);
    }
  };

  const handleStartLocalGame = async () => {
    if (creating) return;
    setCreating(true);
    setErrorText(null);
    try {
      const questions = offlineBank ??
        (state.questions.length ? state.questions : await fetchOrganizerQuestionBank(organizerKey));
      dispatch({
        type: 'START_NEW_GAME',
        payload: { mode, teams: visibleTeams, timerDuration, soundEnabled, simplifiedEffects, questions },
      });
    } catch (err) {
      if (err instanceof HttpApiError && err.code?.startsWith('ORGANIZER_KEY_')) {
        setKeyRequired(true);
      }
      setErrorText('Офлайн ойынды бастау үшін сұрақтар JSON файлын таңдаңыз немесе жүргізуші кілтін енгізіңіз.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-7xl flex-col justify-center px-3 py-5 sm:px-6 sm:py-8">
      <form
        onSubmit={handleCreateOnlineRoom}
        className="stage-panel-cyan rounded-3xl p-5 sm:p-8"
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
              ЗЕРДЕ · MULTIPLAYER БАПТАУЫ
            </div>
            <h1 className="font-display text-2xl font-bold text-[#F4F7FB] sm:text-3xl">
              Командаларды басқару
            </h1>
          </div>
        </div>

        <OrnamentDivider className="my-5" tone="gold" />

        <div className="grid gap-7 xl:grid-cols-12">
          {/* Left column: Mode + Timer + Multiplayer options */}
          <div className="space-y-5 xl:col-span-4">
            {/* Game Mode */}
            <div>
              <label className="mb-2.5 block text-xs font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                Ойын режимі
              </label>
              <div className="grid gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('topics')}
                  className={`flex items-start gap-3.5 rounded-2xl border p-3.5 text-left transition ${
                    mode === 'topics'
                      ? 'border-[#10C5C7] bg-[#10C5C7]/15 shadow-[0_0_24px_-8px_rgba(16,197,199,0.5)]'
                      : 'border-white/10 bg-[#091326]/65 hover:border-white/25'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      mode === 'topics'
                        ? 'bg-[#10C5C7] text-[#091326]'
                        : 'bg-white/10 text-[#10C5C7]'
                    }`}
                  >
                    <Grid3X3 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-broadcast text-sm font-bold text-[#F4F7FB]">
                      №1 · «Тақырыптар»
                    </div>
                    <p className="mt-0.5 text-xs text-[#B6C7DE]">
                      5 санат × 10 карточка · 10 балл
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('brainring')}
                  className={`flex items-start gap-3.5 rounded-2xl border p-3.5 text-left transition ${
                    mode === 'brainring'
                      ? 'border-[#E9BC64] bg-[#E9BC64]/15 shadow-[0_0_24px_-8px_rgba(233,188,100,0.45)]'
                      : 'border-white/10 bg-[#091326]/65 hover:border-white/25'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      mode === 'brainring'
                        ? 'bg-[#E9BC64] text-[#091326]'
                        : 'bg-white/10 text-[#E9BC64]'
                    }`}
                  >
                    <Zap className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-broadcast text-sm font-bold text-[#F4F7FB]">
                      №2 · «Брейн-ринг»
                    </div>
                    <p className="mt-0.5 text-xs text-[#B6C7DE]">
                      Кездейсоқ рет · жылдам жауап сайысы
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Timer duration */}
            <div>
              <label className="mb-2.5 flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                <Clock className="h-4 w-4 text-[#10C5C7]" />
                Сұрақ уақыты (әдепкі — 45 сек)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {TIMER_OPTIONS.map((sec) => {
                  const active = timerDuration === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTimerDuration(sec)}
                      className={`rounded-xl border py-2.5 font-broadcast text-sm font-bold tabular-nums transition ${
                        active
                          ? 'border-[#10C5C7] bg-[#10C5C7] text-[#091326]'
                          : 'border-white/12 bg-[#091326]/70 text-[#D6E2F3] hover:border-white/30'
                      }`}
                    >
                      {sec} сек
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Team Assignment Mode */}
            <div className="rounded-2xl border border-white/10 bg-[#091326]/65 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#E9BC64] uppercase">
                <UserCheck className="h-4 w-4" />
                Қатысушыларды бөлу тәртібі
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAssignmentMode('free')}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    assignmentMode === 'free'
                      ? 'border-[#10C5C7] bg-[#10C5C7]/18 text-[#10C5C7]'
                      : 'border-white/10 bg-white/5 text-[#9BB0CE]'
                  }`}
                >
                  Өзі таңдайды
                </button>
                <button
                  type="button"
                  onClick={() => setAssignmentMode('host')}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    assignmentMode === 'host'
                      ? 'border-[#E9BC64] bg-[#E9BC64]/18 text-[#E9BC64]'
                      : 'border-white/10 bg-white/5 text-[#9BB0CE]'
                  }`}
                >
                  Жүргізуші бөледі
                </button>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-[#C7D6EA]">
                  Ойын барысында қосылуға рұқсат
                </span>
                <button
                  type="button"
                  onClick={() => setAllowLateJoin((v) => !v)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    allowLateJoin
                      ? 'bg-[#10C5C7]/20 text-[#10C5C7]'
                      : 'bg-white/10 text-[#9BB0CE]'
                  }`}
                >
                  {allowLateJoin ? 'Ашық' : 'Жабық'}
                </button>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-[#C7D6EA]">
                  Команда дайындық шегі (қатысушы)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTeamTargetSize((s) => Math.max(1, s - 1))}
                    className="rounded-lg border border-white/15 bg-white/5 p-1 text-[#D6E2F3]"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-6 text-center font-broadcast font-bold tabular-nums text-[#E9BC64]">
                    {teamTargetSize}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTeamTargetSize((s) => Math.min(10, s + 1))}
                    className="rounded-lg border border-white/15 bg-white/5 p-1 text-[#D6E2F3]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Sound & Motion toggles */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                  soundEnabled
                    ? 'border-[#10C5C7]/60 bg-[#10C5C7]/12 text-[#F4F7FB]'
                    : 'border-white/12 bg-[#091326]/65 text-[#9BB0CE]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-[#10C5C7]" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                  Дыбыс
                </span>
                <span>{soundEnabled ? 'Иә' : 'Жоқ'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSimplifiedEffects((v) => !v)}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                  simplifiedEffects
                    ? 'border-[#E9BC64]/60 bg-[#E9BC64]/12 text-[#E9BC64]'
                    : 'border-white/12 bg-[#091326]/65 text-[#9BB0CE]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4" />
                  Жеңіл
                </span>
                <span>{simplifiedEffects ? 'Иә' : 'Жоқ'}</span>
              </button>
            </div>
          </div>

          {/* Right column: 2..12 Teams Builder */}
          <div className="xl:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                <Users className="h-4 w-4 text-[#E9BC64]" />
                Командалар саны (2 – 12)
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Quick count presets */}
                <div className="hidden items-center gap-1 sm:flex">
                  {[2, 4, 6, 8, 12].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTeamCount(preset)}
                      className={`rounded-lg border px-2.5 py-1 font-broadcast text-xs font-bold tabular-nums transition ${
                        teamCount === preset
                          ? 'border-[#10C5C7]/60 bg-[#10C5C7]/20 text-[#10C5C7]'
                          : 'border-white/10 bg-[#091326]/60 text-[#9BB0CE] hover:border-white/25'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                {/* − / + Selector */}
                <div className="flex items-center gap-1 rounded-xl border border-[#E9BC64]/45 bg-[#091326]/85 p-1">
                  <button
                    type="button"
                    aria-label="Команда санын азайту"
                    disabled={teamCount <= MIN_TEAMS}
                    onClick={() =>
                      setTeamCount((c) => Math.max(MIN_TEAMS, c - 1))
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-[#F4F7FB] transition hover:bg-white/15 disabled:opacity-35"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[44px] text-center font-broadcast text-base font-extrabold tabular-nums text-[#E9BC64]">
                    {teamCount}
                  </span>
                  <button
                    type="button"
                    aria-label="Команда санын көбейту"
                    disabled={teamCount >= MAX_TEAMS}
                    onClick={handleAddTeam}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E9BC64] text-[#091326] transition hover:bg-[#f2ce7e] disabled:opacity-35"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid max-h-[460px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {visibleTeams.map((team, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-white/12 bg-[#091326]/78 p-3.5 transition focus-within:border-[#10C5C7]/70"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15"
                        style={{ backgroundColor: `${team.color}22` }}
                      >
                        <TeamEmblemIcon
                          emblem={team.emblem}
                          color={team.color}
                          className="h-4 w-4"
                        />
                      </span>
                      <span className="font-broadcast text-[11px] font-bold tracking-wider text-[#9BB0CE] uppercase">
                        #{idx + 1}
                      </span>
                    </div>

                    {teamCount > MIN_TEAMS && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTeamAt(idx)}
                        title="Команданы өшіру"
                        className="rounded-lg p-1 text-[#9BB0CE] transition hover:bg-[#F25F5C]/15 hover:text-[#F25F5C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={team.name}
                    maxLength={28}
                    onChange={(e) => updateDraft(idx, { name: e.target.value })}
                    placeholder={`${idx + 1}-команда атауы`}
                    className="w-full rounded-xl border border-white/12 bg-[#162640]/85 px-3 py-2 text-sm font-semibold text-[#F4F7FB] placeholder:text-[#6E84A5] focus:border-[#10C5C7] focus:outline-none"
                  />

                  {/* Color swatches */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1">
                    {TEAM_COLOR_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateDraft(idx, { color: hex })}
                        aria-label={`Түс ${hex}`}
                        className={`h-4 w-4 rounded-full border transition ${
                          team.color === hex
                            ? 'scale-125 border-white'
                            : 'border-transparent opacity-65 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>

                  {/* Emblem selector */}
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {TEAM_EMBLEMS.slice(0, 6).map((emb) => (
                      <button
                        key={emb.id}
                        type="button"
                        title={emb.label}
                        onClick={() => updateDraft(idx, { emblem: emb.id })}
                        className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                          team.emblem === emb.id
                            ? 'border-[#E9BC64] bg-[#E9BC64]/20 text-[#E9BC64]'
                            : 'border-white/10 bg-white/5 text-[#9BB0CE] hover:text-[#F4F7FB]'
                        }`}
                      >
                        <TeamEmblemIcon emblem={emb.id} className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
          {keyRequired && (
            <label className="grid gap-1.5 text-sm font-semibold text-[#D6E2F3]">
              Жүргізуші кілті
              <input type="password" value={organizerKey} onChange={(event) => setOrganizerKey(event.target.value)}
                autoComplete="off" className="rounded-lg border border-white/20 bg-[#091326] px-3 py-2 text-white" />
            </label>
          )}
          <label className="grid gap-1.5 text-sm font-semibold text-[#D6E2F3]">
            Офлайн ойынға арналған сұрақтар (JSON)
            <input type="file" accept=".json,application/json" className="max-w-full text-sm"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                setOfflineBank(null);
                setErrorText(null);
                if (!file) return;
                try {
                  const result = validateQuestionBank(JSON.parse(await file.text()));
                  if (!result.valid) { setErrorText(result.error); return; }
                  setOfflineBank(result.questions);
                } catch {
                  setErrorText('Сұрақтар файлы оқылмады. JSON пішімін тексеріңіз.');
                }
              }} />
          </label>
        </div>
        {errorText && (
          <div className="mt-4 rounded-xl border border-[#F25F5C]/50 bg-[#F25F5C]/12 px-4 py-2.5 text-xs font-semibold text-[#FFD2D1]">
            {errorText}
          </div>
        )}

        {/* Footer CTAs */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={handleStartLocalGame}
            disabled={creating}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-[#D6E2F3] transition hover:border-white/30 hover:bg-white/10"
          >
            <Laptop className="h-4 w-4 text-[#9BB0CE]" />
            Бір ноутбукта (офлайн) ойнау
          </button>

          <button
            type="submit"
            disabled={creating}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#10C5C7] to-[#1fdadc] px-8 py-3.5 font-broadcast text-sm font-extrabold tracking-wider text-[#091326] shadow-[0_12px_32px_-8px_rgba(16,197,199,0.7)] transition hover:-translate-y-0.5 disabled:opacity-60 sm:w-auto sm:text-base"
          >
            <Radio className="h-5 w-5" />
            <span>
              {creating ? 'БӨЛМЕ ҚҰРЫЛУДА...' : 'ОЙЫН БӨЛМЕСІН ҚҰРУ'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
