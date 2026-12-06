import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Copy,
  Lock,
  LogOut,
  MonitorPlay,
  Play,
  Plus,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import { DEFAULT_TEAM_PRESETS, MAX_TEAMS, MIN_TEAMS } from '../data/questions';
import { getPublicOrigin, isLocalOnlyOrigin } from '../realtime/config';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import { OrnamentDivider, ShanyrakHalo } from './KazakhOrnament';
import { TeamEmblemIcon } from './TeamEmblemIcon';

interface LobbyScreenProps {
  projectorView?: boolean;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  projectorView = false,
}) => {
  const {
    snapshot,
    connectionStatus,
    openProjectorForRoom,
    updateRoomSettings,
    addTeam,
    removeTeam,
    assignParticipantTeam,
    startGame,
    leaveRoom,
  } = useMultiplayer();
  const { showToast } = useGame();

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [starting, setStarting] = useState(false);

  const code = snapshot?.room.code ?? '';
  const publicOrigin = getPublicOrigin();
  const isLocalHostQr = isLocalOnlyOrigin(publicOrigin);
  const joinUrl = publicOrigin && code ? `${publicOrigin}/?join=${code}` : '';

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 1,
      color: { dark: '#091326', light: '#F4F7FB' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

  if (!snapshot) return null;

  const isHost = !projectorView && snapshot.self?.role === 'HOST';
  const players = snapshot.participants.filter((p) => p.role === 'PLAYER');
  const spectators = snapshot.participants.filter(
    (p) => p.role === 'SPECTATOR',
  );
  const unassignedPlayers = players.filter((p) => !p.teamId);
  const onlineCount = snapshot.participants.filter(
    (p) => p.role !== 'HOST' && p.isOnline,
  ).length;

  const teamGridClass =
    snapshot.teams.length <= 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : snapshot.teams.length <= 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : snapshot.teams.length <= 6
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

  const handleAddTeam = async () => {
    if (snapshot.teams.length >= MAX_TEAMS) return;
    const preset = DEFAULT_TEAM_PRESETS[snapshot.teams.length] ?? {
      name: `${snapshot.teams.length + 1}-команда`,
      color: '#10C5C7',
      emblem: 'sun' as const,
    };
    await addTeam(preset);
    showToast(`«${preset.name}» командасы қосылды`);
  };

  const handleStart = async () => {
    if (starting) return;
    setStarting(true);
    try {
      await startGame();
    } catch (err) {
      showToast((err as Error).message, 'danger');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-[1520px] flex-col justify-between px-4 py-4 sm:px-8 sm:py-5">
      <ShanyrakHalo className="pointer-events-none fixed top-1/2 left-1/2 z-0 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 opacity-20 sm:h-[640px] sm:w-[640px]" />

      {/* Top Status & Controls */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display gold-shimmer-text text-2xl font-bold tracking-wider sm:text-3xl">
            ЗЕРДЕ
          </span>
          <span className="rounded-lg border border-[#10C5C7]/40 bg-[#10C5C7]/15 px-3 py-1 font-broadcast text-xs font-extrabold tracking-wider text-[#10C5C7] uppercase">
            {snapshot.room.mode === 'topics' ? 'Тақырыптар' : 'Брейн-ринг'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#162640]/80 px-3 py-1 text-xs font-semibold text-[#D6E2F3]">
            <span
              className={`h-2 w-2 rounded-full ${
                connectionStatus === 'connected'
                  ? 'bg-[#2DD4A0] shadow-[0_0_8px_#2DD4A0]'
                  : 'bg-[#E9BC64]'
              }`}
            />
            Онлайн: <strong className="tabular-nums">{onlineCount}</strong>
          </span>
        </div>

        {isHost ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openProjectorForRoom(code)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#162640]/80 px-3.5 py-2 text-xs font-bold text-[#D6E2F3] transition hover:border-[#10C5C7]/60 hover:text-[#10C5C7]"
            >
              <MonitorPlay className="h-4 w-4 text-[#10C5C7]" />
              Проектор терезесі
            </button>

            <button
              type="button"
              onClick={() =>
                void updateRoomSettings({ joinOpen: !snapshot.room.joinOpen })
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                snapshot.room.joinOpen
                  ? 'border-[#10C5C7]/45 bg-[#10C5C7]/12 text-[#10C5C7]'
                  : 'border-[#F25F5C]/50 bg-[#F25F5C]/15 text-[#FFD2D1]'
              }`}
            >
              {snapshot.room.joinOpen ? (
                <>
                  <Unlock className="h-4 w-4" />
                  Қосылу ашық
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  Қосылу жабық
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-semibold text-[#9BB0CE] hover:border-[#F25F5C]/40 hover:text-[#FFD2D1]"
            >
              <LogOut className="h-4 w-4" />
              Шығу
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-white/12 bg-[#162640]/80 px-3.5 py-1.5 text-xs font-semibold text-[#9BB0CE]">
            {projectorView ? 'Проектор экраны' : 'Күту залы'}
          </div>
        )}
      </header>

      {/* Main Lobby Hero + QR + Teams */}
      <main className="relative z-10 my-3 grid flex-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Code & QR Spotlight */}
        <div className="stage-panel-cyan flex flex-col items-center rounded-3xl p-5 text-center lg:col-span-4">
          <div className="font-display gold-shimmer-text text-3xl font-bold tracking-wider sm:text-4xl">
            ЗЕРДЕ
          </div>
          <div className="font-broadcast mt-1 text-xs font-extrabold tracking-[0.22em] text-[#10C5C7] uppercase sm:text-sm">
            ОЙЫНҒА ҚОСЫЛЫҢЫЗ
          </div>

          <OrnamentDivider className="my-3 w-full max-w-xs" tone="gold" />

          <div className="text-[11px] font-bold tracking-[0.22em] text-[#9BB0CE] uppercase">
            Бөлме коды
          </div>
          <div className="font-broadcast mt-1 rounded-2xl border border-[#E9BC64]/50 bg-[#091326]/90 px-5 py-2.5 text-3xl font-black tracking-[0.22em] tabular-nums text-[#E9BC64] shadow-[0_0_32px_-8px_rgba(233,188,100,0.45)] sm:text-4xl">
            {code.slice(0, 3)} {code.slice(3)}
          </div>

          {qrDataUrl && (
            <div className="mt-3.5 rounded-2xl bg-[#F4F7FB] p-3 shadow-2xl">
              <img
                src={qrDataUrl}
                alt={`QR код ${code}`}
                className="h-36 w-36 sm:h-44 sm:w-44"
              />
            </div>
          )}

          <p className="mt-2.5 max-w-xs text-xs leading-relaxed text-[#B6C7DE]">
            Телефон камерасымен QR-кодты сканерлеңіз немесе{' '}
            <span className="font-semibold text-[#F4F7FB]">
              ОЙЫНҒА ҚОСЫЛУ
            </span>{' '}
            түймесі арқылы 6 таңбалы кодты енгізіңіз.
          </p>

          {isLocalHostQr && (
            <div className="mt-2 max-w-xs rounded-xl border border-[#E9BC64]/35 bg-[#E9BC64]/10 px-3 py-1.5 text-[11px] leading-snug text-[#F6DFA4]">
              Назар аударыңыз: localhost мекенжайы телефоннан ашылмайды —
              публичный HTTPS сілтеме немесе Wi-Fi IP арқылы ашыңыз.
            </div>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(joinUrl);
                showToast('Қосылу сілтемесі көшірілді', 'gold');
              }}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#10C5C7]"
            >
              <Copy className="h-3.5 w-3.5" />
              Сілтемені көшіру
            </button>
          )}

          <div className="mt-4 flex w-full items-center justify-around border-t border-white/10 pt-3 text-xs">
            <div>
              <div className="font-broadcast text-xl font-extrabold tabular-nums text-[#F4F7FB]">
                {players.length}
              </div>
              <div className="text-[#9BB0CE]">Ойыншы</div>
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div>
              <div className="font-broadcast text-xl font-extrabold tabular-nums text-[#10C5C7]">
                {snapshot.teams.length}
              </div>
              <div className="text-[#9BB0CE]">Команда</div>
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div>
              <div className="font-broadcast text-xl font-extrabold tabular-nums text-[#E9BC64]">
                {spectators.length}
              </div>
              <div className="text-[#9BB0CE]">Көрермен</div>
            </div>
          </div>
        </div>

        {/* Right: Teams Grid + Host Assignment + Start Game */}
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold tracking-[0.18em] text-[#9BB0CE] uppercase">
              <Users className="h-4 w-4 text-[#10C5C7]" />
              Командалар құрамы
            </div>

            {isHost && (
              <div className="flex flex-wrap items-center gap-2">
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/80 px-3 py-1.5 text-xs font-semibold text-[#D6E2F3]"
                >
                  <UserCheck className="h-3.5 w-3.5 text-[#E9BC64]" />
                  {snapshot.room.assignmentMode === 'free'
                    ? 'Еркін таңдау'
                    : 'Жүргізуші бөледі'}
                </button>

                {snapshot.teams.length < MAX_TEAMS && (
                  <button
                    type="button"
                    onClick={() => void handleAddTeam()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#10C5C7]/45 bg-[#10C5C7]/15 px-3 py-1.5 text-xs font-bold text-[#10C5C7] hover:bg-[#10C5C7]/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Команда қосу
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Unassigned players box (for host assignment mode or late arrivals) */}
          {unassignedPlayers.length > 0 && (
            <div className="rounded-2xl border border-[#E9BC64]/45 bg-[#162640]/85 p-4">
              <div className="mb-2.5 text-xs font-bold tracking-wider text-[#E9BC64] uppercase">
                Командасыз қатысушылар ({unassignedPlayers.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {unassignedPlayers.map((player) => (
                  <div
                    key={player.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-white/12 bg-[#091326]/80 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-[#F4F7FB]">
                      {player.name}
                    </span>
                    {isHost && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void assignParticipantTeam(
                              player.id,
                              e.target.value,
                            );
                          }
                        }}
                        aria-label={`${player.name} командасы`}
                        className="rounded-lg border border-[#10C5C7]/40 bg-[#162640] px-2 py-1 text-[11px] font-semibold text-[#10C5C7]"
                      >
                        <option value="">Командаға бөлу...</option>
                        {snapshot.teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Team Cards */}
          <div className={`grid gap-3 ${teamGridClass}`}>
            {snapshot.teams.map((team) => {
              const members = players.filter((p) => p.teamId === team.id);
              const isReady = members.length >= snapshot.room.teamTargetSize;

              return (
                <div
                  key={team.id}
                  className="stage-panel relative flex flex-col justify-between overflow-hidden rounded-2xl p-4"
                >
                  <div
                    className="absolute top-0 right-0 left-0 h-1"
                    style={{ backgroundColor: team.color }}
                  />

                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15"
                          style={{ backgroundColor: `${team.color}22` }}
                        >
                          <TeamEmblemIcon
                            emblem={team.emblem}
                            color={team.color}
                            className="h-4 w-4"
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-broadcast text-base font-bold text-[#F4F7FB]">
                            {team.name}
                          </div>
                          <div className="text-[11px] text-[#9BB0CE] tabular-nums">
                            {members.length} қатысушы
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isReady && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#2DD4A0]/45 bg-[#2DD4A0]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#2DD4A0]">
                            <CheckCircle2 className="h-3 w-3" />
                            Дайын
                          </span>
                        )}
                        {isHost && snapshot.teams.length > MIN_TEAMS && (
                          <button
                            type="button"
                            onClick={() => void removeTeam(team.id)}
                            title="Команданы өшіру"
                            className="rounded-lg p-1 text-[#9BB0CE] hover:bg-[#F25F5C]/15 hover:text-[#F25F5C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Animated Member List */}
                    <div className="mt-3 min-h-[58px] space-y-1.5">
                      {members.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-white/10 px-3 py-2 text-center text-xs text-[#6E84A5]">
                          Қатысушылар күтілуде...
                        </div>
                      ) : (
                        <AnimatePresence initial={false}>
                          {members.map((member) => (
                            <motion.div
                              key={member.id}
                              initial={{ opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: 8 }}
                              className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#091326]/70 px-3 py-1.5 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className={`h-2 w-2 shrink-0 rounded-full ${
                                    member.isOnline
                                      ? 'bg-[#2DD4A0]'
                                      : 'bg-[#6E84A5]'
                                  }`}
                                />
                                <span className="truncate font-semibold text-[#F4F7FB]">
                                  {member.name}
                                </span>
                              </div>
                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void assignParticipantTeam(member.id, null)
                                  }
                                  title="Командадан шығару"
                                  className="text-[10px] font-semibold text-[#9BB0CE] hover:text-[#FFD2D1]"
                                >
                                  Ауыстыру
                                </button>
                              )}
                            </motion.div>
                          ))}
                        </AnimatePresence>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {isHost && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#10C5C7]/35 bg-[#162640]/85 p-4">
              <div className="text-xs text-[#C8D6EA]">
                Барлық командалар дайын болғанда{' '}
                <strong className="text-[#F4F7FB]">«ОЙЫНДЫ БАСТАУ»</strong>{' '}
                түймесін басыңыз (3–2–1 кері санақ қосылады).
              </div>

              <button
                type="button"
                disabled={starting}
                onClick={() => void handleStart()}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#E9BC64] via-[#f5cf7f] to-[#E9BC64] px-8 py-3.5 font-broadcast text-sm font-extrabold tracking-wider text-[#091326] shadow-[0_12px_32px_-8px_rgba(233,188,100,0.65)] transition hover:-translate-y-0.5 disabled:opacity-60 sm:w-auto sm:text-base"
              >
                <Play className="h-5 w-5 fill-current" />
                ОЙЫНДЫ БАСТАУ
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
