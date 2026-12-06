import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  LogOut,
  Users,
} from 'lucide-react';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import type { RoomPreview } from '../types/multiplayer';
import { OrnamentDivider } from './KazakhOrnament';
import { TeamEmblemIcon } from './TeamEmblemIcon';

type JoinStep = 'code' | 'name' | 'team';

export const JoinRoomScreen: React.FC = () => {
  const { dispatch, showToast } = useGame();
  const {
    snapshot,
    initialJoinCode,
    clearInitialJoinCode,
    previewRoom,
    joinRoom,
    selectTeam,
    leaveRoom,
    connectionStatus,
  } = useMultiplayer();

  const [step, setStep] = useState<JoinStep>('code');
  const [code, setCode] = useState<string>(() => initialJoinCode || '');
  const [role, setRole] = useState<'PLAYER' | 'SPECTATOR'>('PLAYER');
  const [name, setName] = useState<string>('');
  const [preview, setPreview] = useState<RoomPreview | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // If arrived via QR code (`/?join=482731`), auto-preview the room cleanly
  useEffect(() => {
    if (!initialJoinCode || snapshot) return;
    setCode(initialJoinCode);
    setLoading(true);
    previewRoom(initialJoinCode)
      .then((res) => {
        setPreview(res);
        setStep('name');
        clearInitialJoinCode();
      })
      .catch((err) => {
        setErrMsg((err as Error).message);
      })
      .finally(() => setLoading(false));
  }, [initialJoinCode, snapshot, previewRoom, clearInitialJoinCode]);

  // Waiting Lobby View (once joined and room is still in 'lobby')
  if (snapshot && snapshot.self) {
    const myTeam = snapshot.teams.find((t) => t.id === snapshot.self?.teamId);
    const teammates = myTeam
      ? snapshot.participants.filter(
          (p) => p.role === 'PLAYER' && p.teamId === myTeam.id,
        )
      : [];

    return (
      <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-6">
        <motion.div
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          className="stage-panel-cyan rounded-3xl p-6 text-center"
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="rounded-lg border border-[#10C5C7]/40 bg-[#10C5C7]/15 px-2.5 py-1 font-broadcast font-bold text-[#10C5C7]">
              Бөлме #{snapshot.room.code}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#9BB0CE]">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionStatus === 'connected'
                    ? 'bg-[#2DD4A0]'
                    : 'bg-[#E9BC64]'
                }`}
              />
              {connectionStatus === 'connected' ? 'Қосылды' : 'Жалғануда...'}
            </span>
          </div>

          <h1 className="font-display gold-shimmer-text mt-3 text-3xl font-bold tracking-wider">
            ЗЕРДЕ
          </h1>
          <div className="font-broadcast mt-2 text-sm font-extrabold tracking-[0.16em] text-[#10C5C7] uppercase">
            ОЙЫН ЖАҚЫНДА БАСТАЛАДЫ
          </div>

          <OrnamentDivider className="my-5" tone="gold" />

          {snapshot.self.role === 'SPECTATOR' ? (
            <div className="rounded-2xl border border-white/12 bg-[#091326]/75 p-4 text-sm text-[#D6E2F3]">
              Сіз <strong className="text-[#E9BC64]">Көрермен</strong> ретінде
              қосылдыңыз. Ойын басталғанда сұрақтар мен табло экранда көрінеді.
            </div>
          ) : myTeam ? (
            <div className="space-y-4 text-left">
              <div
                className="rounded-2xl border p-4"
                style={{
                  borderColor: `${myTeam.color}70`,
                  backgroundColor: `${myTeam.color}16`,
                }}
              >
                <div className="text-[11px] font-bold tracking-wider text-[#9BB0CE] uppercase">
                  Сіздің командаңыз
                </div>
                <div className="mt-1 flex items-center gap-2.5">
                  <TeamEmblemIcon
                    emblem={myTeam.emblem}
                    color={myTeam.color}
                    className="h-5 w-5"
                  />
                  <span className="font-broadcast text-xl font-extrabold text-[#F4F7FB]">
                    {myTeam.name}
                  </span>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#9BB0CE] uppercase">
                  <Users className="h-3.5 w-3.5 text-[#10C5C7]" />
                  Команда мүшелері ({teammates.length})
                </div>
                <div className="space-y-1.5">
                  {teammates.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-[#091326]/75 px-3.5 py-2 text-sm"
                    >
                      <span className="font-semibold text-[#F4F7FB]">
                        {m.name}
                        {m.id === snapshot.self?.participantId && (
                          <span className="ml-2 text-xs text-[#10C5C7]">
                            (Сіз)
                          </span>
                        )}
                      </span>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          m.isOnline ? 'bg-[#2DD4A0]' : 'bg-[#6E84A5]'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : snapshot.room.assignmentMode === 'host' ? (
            <div className="rounded-2xl border border-[#E9BC64]/40 bg-[#091326]/75 p-4 text-sm text-[#D6E2F3]">
              Жүргізуші сізді командаға бөлуін күтіңіз...
            </div>
          ) : (
            <div className="space-y-2 text-left">
              <div className="text-xs font-bold tracking-wider text-[#E9BC64] uppercase">
                КОМАНДАНЫ ТАҢДАҢЫЗ
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {snapshot.teams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void selectTeam(t.id)}
                    className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-[#091326]/80 px-3.5 py-3 text-left transition hover:border-[#10C5C7]"
                  >
                    <TeamEmblemIcon
                      emblem={t.emblem}
                      color={t.color}
                      className="h-4 w-4 shrink-0"
                    />
                    <span className="truncate font-broadcast text-sm font-bold text-[#F4F7FB]">
                      {t.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              void leaveRoom().then(() => {
                dispatch({ type: 'NAVIGATE', screen: 'start' });
              });
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-[#9BB0CE] hover:text-[#FFD2D1]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Бөлмеден шығу
          </button>
        </motion.div>
      </div>
    );
  }

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.replace(/\D/g, '');
    if (clean.length !== 6) {
      setErrMsg('6 таңбалы бөлме кодын толық енгізіңіз.');
      return;
    }
    setErrMsg(null);
    setLoading(true);
    try {
      const res = await previewRoom(clean);
      setCode(clean);
      setPreview(res);
      setStep('name');
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrMsg('Атыңызды енгізіңіз.');
      return;
    }
    setErrMsg(null);

    if (role === 'SPECTATOR' || preview?.assignmentMode === 'host') {
      setLoading(true);
      try {
        await joinRoom({ code, name: name.trim(), role });
        showToast('Ойын бөлмесіне қосылдыңыз', 'gold');
      } catch (err) {
        setErrMsg((err as Error).message);
      } finally {
        setLoading(false);
      }
      return;
    }

    setStep('team');
  };

  const handleFinishJoin = async (teamId: string) => {
    setSelectedTeamId(teamId);
    setErrMsg(null);
    setLoading(true);
    try {
      await joinRoom({
        code,
        name: name.trim(),
        role: 'PLAYER',
        teamId,
      });
      showToast('Командаға қосылдыңыз', 'gold');
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-6">
      <div className="stage-panel-cyan rounded-3xl p-6 sm:p-8">
        <button
          type="button"
          onClick={() => {
            if (step === 'code') {
              dispatch({ type: 'NAVIGATE', screen: 'start' });
            } else if (step === 'name') {
              setStep('code');
            } else {
              setStep('name');
            }
          }}
          className="mb-4 inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-bold text-[#D6E2F3]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Артқа
        </button>

        {/* Step 1: 6-digit code */}
        {step === 'code' && (
          <form onSubmit={handleVerifyCode} className="space-y-5">
            <div>
              <div className="text-xs font-bold tracking-[0.2em] text-[#10C5C7] uppercase">
                ЗЕРДЕ · МОБИЛЬДІ ҚОСЫЛУ
              </div>
              <h1 className="font-display mt-1 text-2xl font-bold text-[#F4F7FB] sm:text-3xl">
                ОЙЫНҒА ҚОСЫЛУ
              </h1>
              <p className="mt-1 text-xs text-[#9BB0CE]">
                Проектордағы немесе жүргізуші экранындағы 6 таңбалы кодты енгізіңіз.
              </p>
            </div>

            <div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="482731"
                autoFocus
                className="w-full rounded-2xl border border-[#10C5C7]/45 bg-[#091326]/90 px-4 py-4 text-center font-broadcast text-3xl font-black tracking-[0.35em] tabular-nums text-[#E9BC64] placeholder:text-[#3E5576] focus:border-[#10C5C7] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRole('PLAYER')}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
                  role === 'PLAYER'
                    ? 'border-[#10C5C7] bg-[#10C5C7]/18 text-[#10C5C7]'
                    : 'border-white/10 bg-[#091326]/70 text-[#9BB0CE]'
                }`}
              >
                <Users className="h-4 w-4" />
                Ойыншы
              </button>
              <button
                type="button"
                onClick={() => setRole('SPECTATOR')}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
                  role === 'SPECTATOR'
                    ? 'border-[#E9BC64] bg-[#E9BC64]/18 text-[#E9BC64]'
                    : 'border-white/10 bg-[#091326]/70 text-[#9BB0CE]'
                }`}
              >
                <Eye className="h-4 w-4" />
                Көрермен
              </button>
            </div>

            {errMsg && (
              <div className="rounded-xl border border-[#F25F5C]/50 bg-[#F25F5C]/12 px-3.5 py-2 text-xs font-semibold text-[#FFD2D1]">
                {errMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || code.length < 6}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#10C5C7] py-3.5 font-broadcast text-sm font-extrabold tracking-wider text-[#091326] transition hover:bg-[#27dcde] disabled:opacity-45"
            >
              <span>{loading ? 'ТЕКСЕРІЛУДЕ...' : 'КЕЛЕСІ'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* Step 2: Enter Name */}
        {step === 'name' && (
          <form onSubmit={handleSubmitName} className="space-y-5">
            <div>
              <div className="text-xs font-bold tracking-[0.2em] text-[#E9BC64] uppercase">
                Бөлме #{code}
              </div>
              <h1 className="font-display mt-1 text-2xl font-bold text-[#F4F7FB]">
                АТЫҢЫЗДЫ ЕНГІЗІҢІЗ
              </h1>
              <p className="mt-1 text-xs text-[#9BB0CE]">
                Тіркелу немесе құпиясөз қажет емес. Тек есіміңізді жазыңыз.
              </p>
            </div>

            <input
              type="text"
              maxLength={28}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Мысалы: Айгүл Серікқызы"
              autoFocus
              className="w-full rounded-2xl border border-white/15 bg-[#091326]/90 px-4 py-3.5 text-base font-semibold text-[#F4F7FB] placeholder:text-[#5B7294] focus:border-[#10C5C7] focus:outline-none"
            />

            {errMsg && (
              <div className="rounded-xl border border-[#F25F5C]/50 bg-[#F25F5C]/12 px-3.5 py-2 text-xs font-semibold text-[#FFD2D1]">
                {errMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#10C5C7] py-3.5 font-broadcast text-sm font-extrabold tracking-wider text-[#091326] transition hover:bg-[#27dcde] disabled:opacity-45"
            >
              <span>
                {loading
                  ? 'ҚОСЫЛУДА...'
                  : role === 'SPECTATOR' || preview?.assignmentMode === 'host'
                    ? 'БӨЛМЕГЕ КІРУ'
                    : 'КОМАНДА ТАҢДАУ'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* Step 3: Pick Team */}
        {step === 'team' && preview && (
          <div className="space-y-4">
            <div>
              <div className="text-xs font-bold tracking-[0.2em] text-[#10C5C7] uppercase">
                {name} · Бөлме #{code}
              </div>
              <h1 className="font-display mt-1 text-2xl font-bold text-[#F4F7FB]">
                КОМАНДАНЫ ТАҢДАҢЫЗ
              </h1>
            </div>

            {errMsg && (
              <div className="rounded-xl border border-[#F25F5C]/50 bg-[#F25F5C]/12 px-3.5 py-2 text-xs font-semibold text-[#FFD2D1]">
                {errMsg}
              </div>
            )}

            <div className="grid max-h-[380px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {preview.teams.map((team) => {
                const picking = loading && selectedTeamId === team.id;
                return (
                  <button
                    key={team.id}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleFinishJoin(team.id)}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-[#091326]/85 px-4 py-3.5 text-left transition hover:-translate-y-0.5 hover:border-[#10C5C7]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15"
                        style={{ backgroundColor: `${team.color}22` }}
                      >
                        <TeamEmblemIcon
                          emblem={team.emblem}
                          color={team.color}
                          className="h-4 w-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-broadcast text-sm font-bold text-[#F4F7FB]">
                          {team.name}
                        </div>
                        <div className="text-[11px] text-[#9BB0CE] tabular-nums">
                          {team.memberCount} қатысушы
                        </div>
                      </div>
                    </div>
                    <Check
                      className={`h-4 w-4 shrink-0 ${
                        picking ? 'text-[#E9BC64]' : 'text-[#10C5C7]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
