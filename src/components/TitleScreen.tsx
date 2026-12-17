import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Plus,
  Trophy,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AchievementDatesMap,
  AchievementId,
  EquippedAchievementPref,
} from '../shared/achievements';
import { sanitizeAvatar } from '../shared/avatarUtils';
import {
  createDefaultTournamentConfig,
  getLateRegCloseLevel,
  regenerateTournamentBlindLevels,
  sanitizeTournamentConfig,
  type TournamentPreset,
} from '../shared/tournament';
import { resolvePlayerAvatarProfile, type RankTier } from '../shared/playerProfile';
import type {
  LeaderboardEntry,
  RoomMode,
  RoomSummary,
  TournamentBlindLevel,
  TournamentConfig,
} from '../shared/types';
import { useAuth } from '../context/AuthContext';
import type { PersonalCenterTab } from './PersonalCenterModal';
import { PlayerAvatar } from './PlayerAvatar';
import { SeatEntryModal } from './SeatEntryModal';

interface TitleScreenProps {
  initialName: string;
  initialRoom: string;
  invitedRoomId?: string | null;
  initialAvatar: string;
  achievements?: AchievementId[];
  achievementDates?: AchievementDatesMap;
  equippedPref?: EquippedAchievementPref;
  isDesktop?: boolean;
  rooms: RoomSummary[];
  leaderboard?: LeaderboardEntry[];
  errorMessage: string | null;
  onEnterTable: (playerName: string, roomId: string, avatar: string) => void;
  onDismissInvite?: () => void;
  onCreateRoom: (params: {
    tableName: string;
    roomId?: string;
    smallBlind: number;
    bigBlind: number;
    startingChips: number;
    turnTimeoutSec: number;
    allowRebuy?: boolean;
    botAutoReveal?: boolean;
    roomMode?: RoomMode;
    tournament?: TournamentConfig;
  }) => Promise<RoomSummary | null>;
  onDeleteRoom: (roomId: string) => Promise<void> | void;
  onOpenPersonalCenter: (tab?: PersonalCenterTab) => void;
  onOpenEmailLogin: () => void;
  onOpenCardGallery: () => void;
  fadingOut?: boolean;
}

const BLIND_PRESETS = [
  { label: '5 / 10', sb: 5, bb: 10 },
  { label: '10 / 20', sb: 10, bb: 20 },
  { label: '25 / 50', sb: 25, bb: 50 },
  { label: '50 / 100', sb: 50, bb: 100 },
] as const;

const CHIP_PRESETS = [1000, 2000, 5000, 10000] as const;

const TURN_TIMER_PRESETS = [
  { label: '15s', sec: 15 },
  { label: '30s', sec: 30 },
  { label: '60s', sec: 60 },
  { label: '120s', sec: 120 },
  { label: '不限时', sec: 0 },
] as const;

const DEFAULT_TOURNAMENT_CONFIG = createDefaultTournamentConfig();

const TOURNAMENT_PRESETS: Array<{ id: TournamentPreset; label: string }> = [
  { id: 'standard', label: '标准' },
  { id: 'turbo', label: '快速' },
  { id: 'slow', label: '慢速' },
  { id: 'ten-levels', label: '推荐·10级' },
];

const RANK_TIER_TEXT_CLASS: Record<RankTier, string> = {
  bronze: 'text-[#C8946D]',
  silver: 'text-[#BFCBD7]',
  gold: 'text-[#E3C682]',
  platinum: 'text-[#96C7C1]',
  diamond: 'text-[#94CBE8]',
  master: 'text-[#F0D994]',
};

export function TitleScreen({
  initialName,
  initialRoom,
  invitedRoomId = null,
  initialAvatar,
  achievements = [],
  achievementDates = {},
  equippedPref,
  isDesktop = true,
  rooms,
  leaderboard = [],
  errorMessage,
  onEnterTable,
  onDismissInvite,
  onCreateRoom,
  onDeleteRoom,
  onOpenPersonalCenter,
  onOpenEmailLogin,
  onOpenCardGallery,
  fadingOut = false,
}: TitleScreenProps) {
  const { profile, authError, clearAuthError } = useAuth();
  const [customCodeOpen, setCustomCodeOpen] = useState(false);
  const [customRoomCode, setCustomRoomCode] = useState(invitedRoomId || initialRoom || '');
  const [pendingSeatRoom, setPendingSeatRoom] = useState<{
    roomId: string;
    tableName: string;
  } | null>(null);
  const handledInviteRef = useRef<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [customSb, setCustomSb] = useState(10);
  const [customBb, setCustomBb] = useState(20);
  const [startingChips, setStartingChips] = useState<number>(2000);
  const [turnTimeoutSec, setTurnTimeoutSec] = useState<number>(30);
  const [allowRebuy, setAllowRebuy] = useState<boolean>(true);
  const [botAutoReveal, setBotAutoReveal] = useState<boolean>(false);
  const [creating, setCreating] = useState(false);
  const [roomType, setRoomType] = useState<RoomMode>('cash');
  const [createError, setCreateError] = useState<string | null>(null);

  const [tBuyIn, setTBuyIn] = useState<number>(DEFAULT_TOURNAMENT_CONFIG.buyIn);
  const [tDuration, setTDuration] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.durationMinutes
  );
  const [tMinPlayers, setTMinPlayers] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.minPlayers
  );
  const [tMaxPlayers, setTMaxPlayers] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.maxPlayers
  );
  const [tBlindMode, setTBlindMode] = useState<'time' | 'hands'>(
    DEFAULT_TOURNAMENT_CONFIG.blindMode
  );
  const [tLevelDuration, setTLevelDuration] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.levelDurationMinutes
  );
  const [tHandsPerLevel, setTHandsPerLevel] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.handsPerLevel
  );
  const [tMaxRebuys, setTMaxRebuys] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.maxRebuys
  );
  const [tAllowLateReg, setTAllowLateReg] = useState<boolean>(
    DEFAULT_TOURNAMENT_CONFIG.allowLateRegistration
  );
  const [tBotCount, setTBotCount] = useState<number>(
    DEFAULT_TOURNAMENT_CONFIG.botCount
  );
  const [tLevels, setTLevels] = useState<TournamentBlindLevel[]>(
    DEFAULT_TOURNAMENT_CONFIG.blindLevels
  );
  const [tPreset, setTPreset] = useState<TournamentPreset | 'custom'>('standard');

  const avatar = sanitizeAvatar(initialAvatar);

  const previewProfile = resolvePlayerAvatarProfile(
    {
      name: initialName.trim() || profile?.displayName || 'V',
      avatar,
      achievements: achievements.length > 0 ? achievements : (profile?.achievements ?? []),
      achievementDates:
        Object.keys(achievementDates).length > 0
          ? achievementDates
          : (profile?.achievementDates ?? {}),
      equippedAchievement: equippedPref ?? profile?.equippedAchievement,
      winStreak: profile?.currentWinStreak ?? 0,
      isBot: false,
    },
    leaderboard
  );

  const openSeatModalForRoom = (roomId: string, tableName?: string) => {
    const cleanId = roomId.trim().toUpperCase() || 'CLUB01';
    const matched = rooms.find((r) => r.roomId === cleanId);
    setPendingSeatRoom({
      roomId: cleanId,
      tableName: tableName || matched?.tableName || '私人牌桌',
    });
  };

  // Auto-open SeatEntryModal once when arriving via an explicit invite URL (?room=XXXX)
  useEffect(() => {
    if (!invitedRoomId || fadingOut) return;
    const cleanInvite = invitedRoomId.trim().toUpperCase();
    if (!cleanInvite || handledInviteRef.current === cleanInvite) return;
    handledInviteRef.current = cleanInvite;
    const matched = rooms.find((r) => r.roomId === cleanInvite);
    setCustomRoomCode(cleanInvite);
    setPendingSeatRoom({
      roomId: cleanInvite,
      tableName: matched?.tableName || `受邀牌桌 ${cleanInvite}`,
    });
  }, [invitedRoomId, rooms, fadingOut]);

  // Keep pending invite table name synced once rooms list arrives from server
  useEffect(() => {
    if (!pendingSeatRoom) return;
    const matched = rooms.find((r) => r.roomId === pendingSeatRoom.roomId);
    if (matched && matched.tableName !== pendingSeatRoom.tableName) {
      setPendingSeatRoom((curr) =>
        curr && curr.roomId === matched.roomId ? { ...curr, tableName: matched.tableName } : curr
      );
    }
  }, [rooms, pendingSeatRoom]);

  const handleCustomCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = customRoomCode.trim().toUpperCase();
    if (!cleanCode) return;
    openSeatModalForRoom(cleanCode);
  };

  const applyTournamentPacing = (patch: {
    buyIn?: number;
    durationMinutes?: number;
    blindMode?: 'time' | 'hands';
    levelDurationMinutes?: number;
    handsPerLevel?: number;
  }) => {
    const next = {
      buyIn: patch.buyIn ?? tBuyIn,
      durationMinutes: patch.durationMinutes ?? tDuration,
      blindMode: patch.blindMode ?? tBlindMode,
      levelDurationMinutes: patch.levelDurationMinutes ?? tLevelDuration,
      handsPerLevel: patch.handsPerLevel ?? tHandsPerLevel,
    };
    if (patch.buyIn !== undefined) setTBuyIn(patch.buyIn);
    if (patch.durationMinutes !== undefined) setTDuration(patch.durationMinutes);
    if (patch.blindMode !== undefined) setTBlindMode(patch.blindMode);
    if (patch.levelDurationMinutes !== undefined) {
      setTLevelDuration(patch.levelDurationMinutes);
    }
    if (patch.handsPerLevel !== undefined) {
      setTHandsPerLevel(patch.handsPerLevel);
    }
    setTLevels(
      regenerateTournamentBlindLevels(
        next,
        tPreset === 'custom' ? 'standard' : tPreset
      )
    );
  };

  const applyTournamentPreset = (preset: TournamentPreset) => {
    setTPreset(preset);
    setTLevels(
      regenerateTournamentBlindLevels(
        {
          buyIn: tBuyIn,
          durationMinutes: tDuration,
          blindMode: tBlindMode,
          levelDurationMinutes: tLevelDuration,
          handsPerLevel: tHandsPerLevel,
        },
        preset
      )
    );
  };

  const updateTournamentLevel = (
    index: number,
    patch: Partial<TournamentBlindLevel>
  ) => {
    setTPreset('custom');
    setTLevels((levels) =>
      levels.map((level, i) =>
        i === index ? { ...level, ...patch } : level
      )
    );
  };

  const addTournamentLevel = () => {
    setTPreset('custom');
    setTLevels((levels) => {
      if (levels.length >= 30) return levels;
      const last = levels[levels.length - 1];
      const nextSb = Math.max(1, Math.round(last.smallBlind * 1.3));
      const nextBb = Math.max(nextSb + 1, Math.round(last.bigBlind * 1.3));
      return [
        ...levels,
        {
          smallBlind: nextSb,
          bigBlind: nextBb,
          ante: Math.max(last.ante, Math.floor(nextSb / 4)),
        },
      ];
    });
  };

  const removeTournamentLevel = (index: number) => {
    if (tLevels.length <= 2) return;
    setTPreset('custom');
    setTLevels((levels) => levels.filter((_, i) => i !== index));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreateError(null);

    if (roomType === 'tournament') {
      const parsed = sanitizeTournamentConfig({
        buyIn: tBuyIn,
        durationMinutes: tDuration,
        minPlayers: tMinPlayers,
        maxPlayers: tMaxPlayers,
        blindMode: tBlindMode,
        levelDurationMinutes: tLevelDuration,
        handsPerLevel: tHandsPerLevel,
        maxRebuys: tMaxRebuys,
        allowLateRegistration: tAllowLateReg,
        botCount: tBotCount,
        blindLevels: tLevels,
      });
      if (!parsed.ok) {
        setCreateError(parsed.error);
        return;
      }
      const config = parsed.config;
      setCreating(true);
      try {
        const created = await onCreateRoom({
          tableName: newTableName.trim(),
          smallBlind: config.blindLevels[0].smallBlind,
          bigBlind: config.blindLevels[0].bigBlind,
          startingChips: config.buyIn,
          turnTimeoutSec: 30,
          allowRebuy: config.maxRebuys > 0,
          botAutoReveal: false,
          roomMode: 'tournament',
          tournament: config,
        });
        if (created) {
          setNewTableName('');
          setCreateOpen(false);
          openSeatModalForRoom(created.roomId, created.tableName);
        }
      } finally {
        setCreating(false);
      }
      return;
    }

    const sb = Math.max(1, Math.min(5000, Math.floor(Number(customSb) || 10)));
    const bb = Math.max(sb + 1, Math.min(10000, Math.floor(Number(customBb) || sb * 2)));
    setCreating(true);
    const safeStarting = Math.max(
      bb * 10,
      Math.min(200_000, Math.floor(Number(startingChips) || 2000))
    );
    const safeTurnTimeout =
      turnTimeoutSec <= 0 ? 0 : Math.max(10, Math.min(180, Math.floor(Number(turnTimeoutSec) || 30)));
    try {
      const created = await onCreateRoom({
        tableName: newTableName.trim(),
        smallBlind: sb,
        bigBlind: bb,
        startingChips: safeStarting,
        turnTimeoutSec: safeTurnTimeout,
        allowRebuy,
        botAutoReveal,
        roomMode: 'cash',
      });
      if (created) {
        setNewTableName('');
        setAllowRebuy(true);
        setBotAutoReveal(false);
        setCreateOpen(false);
        openSeatModalForRoom(created.roomId, created.tableName);
      }
    } finally {
      setCreating(false);
    }
  };

  const displayError = createError || authError || errorMessage;

  return (
    <main
      data-testid="title-screen"
      aria-hidden={fadingOut || undefined}
      className={`${
        fadingOut
          ? 'fixed inset-0 z-30 pointer-events-none animate-lobby-fade-out'
          : 'relative z-10'
      } flex min-h-dvh flex-col justify-between overflow-x-hidden ${
        isDesktop
          ? 'bg-gradient-to-b from-[#080A0B]/74 via-[#080A0B]/34 to-[#080A0B]/78 lg:bg-gradient-to-r lg:from-[#080A0B]/92 lg:via-[#080A0B]/58 lg:to-[#080A0B]/12'
          : 'bg-[radial-gradient(ellipse_at_top,#10261E_0%,#090B0C_68%)]'
      }`}
    >
      {/* Slim Architectural Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3.5 sm:gap-4 sm:px-8 sm:py-4">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <svg
            viewBox="0 0 36 36"
            className="h-6 w-6 sm:h-7 sm:w-7 shrink-0"
            aria-hidden="true"
          >
            <rect
              x="1"
              y="1"
              width="34"
              height="34"
              rx="6"
              fill="#0E261D"
              stroke="#D4A853"
              strokeWidth="1.2"
            />
            <path
              d="M18 8 C13.5 14 9.5 17.5 9.5 21.5 C9.5 24.5 11.8 26.5 14.5 26.5 C16.2 26.5 17.3 25.6 18 24.5 C18.7 25.6 19.8 26.5 21.5 26.5 C24.2 26.5 26.5 24.5 26.5 21.5 C26.5 17.5 22.5 14 18 8 Z M16.3 26.5 L14.5 30 L21.5 30 L19.7 26.5 Z"
              fill="#D4A853"
            />
          </svg>
          <span className="font-display text-lg sm:text-xl font-bold tracking-[0.08em] text-[#F3F1EC]">
            VELVET
          </span>
        </div>

        <nav
          aria-label="大厅导航"
          className="flex items-center gap-3.5 sm:gap-5 text-xs font-medium shrink-0"
        >
          <button
            type="button"
            data-testid="open-card-gallery-btn"
            onClick={onOpenCardGallery}
            className="touch-manipulation py-1.5 text-[#A8B2AD] hover:text-[#F5F2EB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            牌面图鉴
          </button>

          <span aria-hidden="true" className="h-3.5 w-px bg-white/[0.1]" />

          {profile ? (
            <button
              type="button"
              data-testid="open-personal-center-btn"
              onClick={() => onOpenPersonalCenter('achievements')}
              className="touch-manipulation inline-flex items-center gap-2 py-1 text-[#F3F1EC] hover:text-[#E8CF96] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PlayerAvatar
                avatar={previewProfile.avatar}
                name={initialName.trim() || profile.displayName || 'V'}
                size="xs"
                rankTier={previewProfile.rankTier}
                showRankAura
              />
              <span className="max-w-[96px] truncate font-medium">
                {initialName.trim() || profile.displayName || '个人中心'}
              </span>
              <span
                data-testid="lobby-rank-tier"
                className={`text-[11px] font-semibold ${RANK_TIER_TEXT_CLASS[previewProfile.rankTier]}`}
              >
                {previewProfile.rankTierLabel}
              </span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="email-signin-btn"
              onClick={() => {
                clearAuthError();
                onOpenEmailLogin();
              }}
              className="touch-manipulation py-1.5 text-[#E6CF96] hover:text-[#F8E6B3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              登录
            </button>
          )}
        </nav>
      </header>

      {/* Open Salon Canvas: Left Editorial Directory, Right Open 3D Table */}
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-6 sm:px-8 sm:py-8">
        <section className="w-full max-w-[540px]">
          <h1
            className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#F5F2EB] leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            德州扑克私人牌室
          </h1>
          <p className="mt-2.5 max-w-md text-sm tracking-wide text-[#9DA7A2]">
            无上限德州扑克 · 两人即开，自定义盲注与筹码深度
          </p>

          {invitedRoomId && (
            <div
              data-testid="invite-room-banner"
              className="mt-5 flex items-center justify-between gap-3 rounded-md border border-white/[0.12] border-l-2 border-l-[#D4A853] bg-[#0C0F11]/92 px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <span className="text-[#9AA5A0]">收到牌桌邀请 · 房号 </span>
                <span className="font-mono-num font-bold text-[#E8CF96]">{invitedRoomId}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="join-invited-room-btn"
                  onClick={() => openSeatModalForRoom(invitedRoomId)}
                  className="touch-manipulation inline-flex h-7 items-center gap-1 rounded bg-[#D4A853] px-3 text-xs font-bold text-[#0F1210] hover:bg-[#E1B968] transition-colors cursor-pointer"
                >
                  <span>进入该桌</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
                {onDismissInvite && (
                  <button
                    type="button"
                    onClick={onDismissInvite}
                    aria-label="关闭邀请提示"
                    className="flex h-7 w-7 items-center justify-center rounded text-[#848F8A] hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Directory Toolbar */}
          <div className="mt-8 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2 text-xs text-[#8D9792]">
              <span className="font-medium text-[#DEDAD2]">牌桌大厅</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{rooms.length} 桌在线</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                data-testid="toggle-room-code-btn"
                onClick={() => setCustomCodeOpen((prev) => !prev)}
                className="touch-manipulation text-xs text-[#9AA5A0] hover:text-[#E8CF96] transition-colors whitespace-nowrap cursor-pointer"
              >
                {customCodeOpen ? '收起房号' : '输房号加入'}
              </button>

              <button
                type="button"
                data-testid="toggle-create-room-btn"
                onClick={() => setCreateOpen((prev) => !prev)}
                className="touch-manipulation inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D4A853]/50 bg-[#0D1012]/85 px-3 text-xs font-semibold text-[#F0D99F] backdrop-blur-sm hover:border-[#D4A853]/75 hover:bg-[#191710]/95 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {createOpen ? (
                  <>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>收起</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>创建牌桌</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Compact Join-by-Room-Code Bar */}
          {customCodeOpen && (
            <form
              onSubmit={handleCustomCodeSubmit}
              className="mt-3 flex items-center gap-2"
            >
              <input
                id="room-code-input"
                type="text"
                maxLength={12}
                placeholder="输入好友分享的房间号"
                value={customRoomCode}
                onChange={(e) => setCustomRoomCode(e.target.value.toUpperCase())}
                className="font-mono-num h-9 flex-1 rounded border border-white/[0.12] bg-[#080A0B]/95 px-3 text-sm text-[#E8CF96] placeholder:text-[#5B6460] focus:border-[#D4A853] focus:outline-none"
              />
              <button
                type="submit"
                className="touch-manipulation inline-flex h-9 items-center gap-1 rounded bg-[#D4A853] px-3.5 text-xs font-bold text-[#0F1210] hover:bg-[#E1B968] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>进入</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          )}

          {/* Inline Create Table Form */}
          {createOpen && (
            <form
              onSubmit={handleCreateSubmit}
              className="mt-4 border border-[#D4A853]/30 bg-[#0E1113]/95 p-4 sm:p-5 rounded-md space-y-4"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="create-table-name"
                    className="text-[11px] font-medium text-[#A1ABA6]"
                  >
                    牌桌名称（可选）
                  </label>
                  <span className="text-[11px] text-[#78837E]">房间号将自动生成</span>
                </div>
                <input
                  id="create-table-name"
                  type="text"
                  maxLength={24}
                  placeholder="例：周末好友局"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="h-9 w-full rounded border border-white/[0.12] bg-[#080A0B] px-3 text-sm text-[#F3F1EC] placeholder:text-[#5B6460] focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-[11px] font-medium text-[#A1ABA6] mb-1.5">
                  房间类型
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="room-type-cash-btn"
                    onClick={() => setRoomType('cash')}
                    className={`touch-manipulation h-9 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      roomType === 'cash'
                        ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                        : 'border-white/[0.1] bg-[#080A0B] text-[#949E99] hover:text-white'
                    }`}
                  >
                    现金局
                  </button>
                  <button
                    type="button"
                    data-testid="room-type-tournament-btn"
                    onClick={() => setRoomType('tournament')}
                    className={`touch-manipulation inline-flex h-9 items-center justify-center gap-1.5 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      roomType === 'tournament'
                        ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                        : 'border-white/[0.1] bg-[#080A0B] text-[#949E99] hover:text-white'
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>锦标赛（MTT）</span>
                  </button>
                </div>
              </div>

              {roomType === 'cash' && (
                <>
              <div>
                <span className="block text-[11px] font-medium text-[#A1ABA6] mb-1.5">
                  盲注级别
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {BLIND_PRESETS.map((preset) => {
                    const active = customSb === preset.sb && customBb === preset.bb;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setCustomSb(preset.sb);
                          setCustomBb(preset.bb);
                        }}
                        className={`touch-manipulation font-mono-num h-8 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                            : 'border-white/[0.1] bg-[#080A0B] text-[#949E99] hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2 rounded border border-white/[0.1] bg-[#080A0B] px-2.5 h-8">
                    <span className="text-[11px] text-[#8E9893] shrink-0">小盲</span>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      aria-label="自定义小盲"
                      value={customSb}
                      onChange={(e) => setCustomSb(Number(e.target.value))}
                      className="font-mono-num w-full bg-transparent text-right text-xs text-[#F3F1EC] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 rounded border border-white/[0.1] bg-[#080A0B] px-2.5 h-8">
                    <span className="text-[11px] text-[#8E9893] shrink-0">大盲</span>
                    <input
                      type="number"
                      min={2}
                      max={10000}
                      aria-label="自定义大盲"
                      value={customBb}
                      onChange={(e) => setCustomBb(Number(e.target.value))}
                      className="font-mono-num w-full bg-transparent text-right text-xs text-[#E8CF96] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="create-starting-chips"
                    className="text-[11px] font-medium text-[#A1ABA6]"
                  >
                    初始筹码
                  </label>
                  <span className="font-mono-num text-[11px] text-[#7D8782]">
                    最低 {(Math.max(2, customBb) * 10).toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {CHIP_PRESETS.map((chips) => (
                    <button
                      key={chips}
                      type="button"
                      onClick={() => setStartingChips(chips)}
                      className={`touch-manipulation font-mono-num h-8 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                        startingChips === chips
                          ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                          : 'border-white/[0.1] bg-[#080A0B] text-[#949E99] hover:text-white'
                      }`}
                    >
                      {chips.toLocaleString()}
                    </button>
                  ))}
                  <input
                    id="create-starting-chips"
                    type="number"
                    min={Math.max(2, customBb) * 10}
                    max={200000}
                    step={100}
                    aria-label="自定义初始筹码"
                    value={startingChips}
                    onChange={(e) => setStartingChips(Number(e.target.value))}
                    className="font-mono-num h-8 w-full rounded border border-white/[0.12] bg-[#080A0B] px-2 text-center text-xs text-[#E8CF96] focus:border-[#D4A853] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-[#A1ABA6]">回合倒计时</span>
                  <span className="font-mono-num text-[11px] text-[#8CC9AA]">
                    {turnTimeoutSec === 0 ? '已取消倒计时' : `每回合 ${turnTimeoutSec} 秒`}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {TURN_TIMER_PRESETS.map((preset) => {
                    const active = turnTimeoutSec === preset.sec;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        data-testid={`turn-timer-preset-${preset.sec}`}
                        onClick={() => setTurnTimeoutSec(preset.sec)}
                        className={`touch-manipulation font-mono-num h-8 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? preset.sec === 0
                              ? 'border-[#34D399]/75 bg-[#34D399]/16 text-[#8CE7C1]'
                              : 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                            : 'border-white/[0.1] bg-[#080A0B] text-[#949E99] hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <input
                    id="create-turn-timeout-slider"
                    data-testid="turn-timeout-slider"
                    type="range"
                    min={10}
                    max={185}
                    step={5}
                    aria-label="回合倒计时滑块（拉至最右取消倒计时）"
                    value={turnTimeoutSec === 0 ? 185 : turnTimeoutSec}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setTurnTimeoutSec(v > 180 ? 0 : v);
                    }}
                    className="poker-slider flex-1"
                  />
                  <span className="font-mono-num w-14 text-right text-[11px] text-[#C8D0CC] shrink-0">
                    {turnTimeoutSec === 0 ? '不限时' : `${turnTimeoutSec}s`}
                  </span>
                </div>
              </div>

              <label
                htmlFor="create-allow-rebuy-checkbox"
                className="flex items-start gap-2.5 rounded border border-white/[0.08] bg-[#080A0B]/70 px-3 py-2.5 cursor-pointer hover:border-white/[0.16] transition-colors select-none"
              >
                <input
                  id="create-allow-rebuy-checkbox"
                  data-testid="allow-rebuy-checkbox"
                  type="checkbox"
                  checked={allowRebuy}
                  onChange={(e) => setAllowRebuy(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-[#101416] accent-[#D4A853] cursor-pointer"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-[#E8EDE9]">
                    <span>允许玩家随意补充筹码</span>
                    <span
                      className={`text-[10px] font-semibold ${
                        allowRebuy ? 'text-[#8CC9AA]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {allowRebuy ? '可补码' : '禁补码'}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#838D88]">
                    开启后玩家可在局间或出局时补满至初始筹码；取消勾选则本桌禁止补码（淘汰制）
                  </span>
                </span>
              </label>

              <label
                htmlFor="create-bot-auto-reveal-checkbox"
                className="flex items-start gap-2.5 rounded border border-white/[0.08] bg-[#080A0B]/70 px-3 py-2.5 cursor-pointer hover:border-white/[0.16] transition-colors select-none"
              >
                <input
                  id="create-bot-auto-reveal-checkbox"
                  data-testid="bot-auto-reveal-checkbox"
                  type="checkbox"
                  checked={botAutoReveal}
                  onChange={(e) => setBotAutoReveal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-[#101416] accent-[#D4A853] cursor-pointer"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-[#E8EDE9]">
                    <span>一局结束后 AI 陪练自动亮牌</span>
                    <span
                      className={`text-[10px] font-semibold ${
                        botAutoReveal ? 'text-[#8CC9AA]' : 'text-[#7D8882]'
                      }`}
                    >
                      {botAutoReveal ? '自动亮牌' : '按规则隐藏'}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#838D88]">
                    开启后每手牌结束时，本手所有 AI 陪练自动展示底牌（含弃牌与偷池），方便复盘
                  </span>
                </span>
              </label>
                </>
              )}

              {roomType === 'tournament' && (
                <>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="rounded border border-white/[0.1] bg-[#080A0B] px-3 py-2">
                      <span className="block text-[11px] text-[#8E9893]">
                        固定买入（初始筹码）
                      </span>
                      <input
                        id="tournament-buyin-input"
                        data-testid="tournament-buyin-input"
                        type="number"
                        min={100}
                        max={200000}
                        step={100}
                        value={tBuyIn}
                        onChange={(e) =>
                          applyTournamentPacing({
                            buyIn: Number(e.target.value),
                          })
                        }
                        className="font-mono-num mt-1 h-7 w-full bg-transparent text-sm font-semibold text-[#E8CF96] focus:outline-none"
                      />
                    </label>
                    <label className="rounded border border-white/[0.1] bg-[#080A0B] px-3 py-2">
                      <span className="block text-[11px] text-[#8E9893]">
                        整场比赛总时长（分钟）
                      </span>
                      <input
                        id="tournament-duration-input"
                        data-testid="tournament-duration-input"
                        type="number"
                        min={5}
                        max={600}
                        value={tDuration}
                        onChange={(e) =>
                          applyTournamentPacing({
                            durationMinutes: Number(e.target.value),
                          })
                        }
                        className="font-mono-num mt-1 h-7 w-full bg-transparent text-sm font-semibold text-[#F3F1EC] focus:outline-none"
                      />
                    </label>
                    <label className="rounded border border-white/[0.1] bg-[#080A0B] px-3 py-2">
                      <span className="block text-[11px] text-[#8E9893]">
                        最少开赛人数
                      </span>
                      <input
                        id="tournament-min-players-input"
                        data-testid="tournament-min-players-input"
                        type="number"
                        min={2}
                        max={22}
                        value={tMinPlayers}
                        onChange={(e) =>
                          setTMinPlayers(Number(e.target.value))
                        }
                        className="font-mono-num mt-1 h-7 w-full bg-transparent text-sm font-semibold text-[#F3F1EC] focus:outline-none"
                      />
                    </label>
                    <label className="rounded border border-white/[0.1] bg-[#080A0B] px-3 py-2">
                      <span className="block text-[11px] text-[#8E9893]">
                        参赛人数上限
                      </span>
                      <input
                        id="tournament-max-players-input"
                        data-testid="tournament-max-players-input"
                        type="number"
                        min={2}
                        max={22}
                        value={tMaxPlayers}
                        onChange={(e) => {
                          const nextMax = Number(e.target.value);
                          setTMaxPlayers(nextMax);
                          if (tBotCount > Math.max(0, nextMax - 1)) {
                            setTBotCount(Math.max(0, nextMax - 1));
                          }
                        }}
                        className="font-mono-num mt-1 h-7 w-full bg-transparent text-sm font-semibold text-[#F3F1EC] focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded border border-white/[0.1] bg-[#080A0B]/70 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#E8EDE9]">
                        AI 陪练数量（仅创建时配置）
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#7D8782]">
                        AI 陪练立即入桌并计入开赛人数与参赛人数上限，开赛后不可增减
                      </div>
                    </div>
                    <input
                      id="tournament-bot-count-input"
                      data-testid="tournament-bot-count-input"
                      type="number"
                      min={0}
                      max={Math.max(0, tMaxPlayers - 1)}
                      value={tBotCount}
                      onChange={(e) =>
                        setTBotCount(
                          Math.max(
                            0,
                            Math.min(
                              Math.max(0, tMaxPlayers - 1),
                              Number(e.target.value)
                            )
                          )
                        )
                      }
                      className="font-mono-num h-8 w-20 shrink-0 rounded border border-white/[0.12] bg-[#080A0B] px-2 text-center text-xs text-[#F3F1EC] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div className="rounded border border-white/[0.1] bg-[#080A0B]/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#A1ABA6]">
                        升盲方式
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid="tournament-blind-mode-time"
                          onClick={() =>
                            applyTournamentPacing({ blindMode: 'time' })
                          }
                          className={`touch-manipulation h-8 rounded border px-4 text-xs font-semibold transition-colors cursor-pointer ${
                            tBlindMode === 'time'
                              ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                              : 'border-white/[0.1] bg-[#0C0F11] text-[#949E99] hover:text-white'
                          }`}
                        >
                          按时间
                        </button>
                        <button
                          type="button"
                          data-testid="tournament-blind-mode-hands"
                          onClick={() =>
                            applyTournamentPacing({ blindMode: 'hands' })
                          }
                          className={`touch-manipulation h-8 rounded border px-4 text-xs font-semibold transition-colors cursor-pointer ${
                            tBlindMode === 'hands'
                              ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                              : 'border-white/[0.1] bg-[#0C0F11] text-[#949E99] hover:text-white'
                          }`}
                        >
                          按手数
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="text-[11px] text-[#8E9893]">
                        {tBlindMode === 'time'
                          ? '每级盲注时长（分钟）'
                          : '每级盲注手数'}
                      </span>
                      <input
                        id="tournament-level-pace-input"
                        type="number"
                        min={1}
                        max={tBlindMode === 'time' ? 60 : 50}
                        aria-label={
                          tBlindMode === 'time'
                            ? '每级盲注时长（分钟）'
                            : '每级盲注手数'
                        }
                        value={
                          tBlindMode === 'time'
                            ? tLevelDuration
                            : tHandsPerLevel
                        }
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          if (tBlindMode === 'time') {
                            applyTournamentPacing({
                              levelDurationMinutes: value,
                            });
                          } else {
                            applyTournamentPacing({ handsPerLevel: value });
                          }
                        }}
                        className="font-mono-num h-8 w-20 rounded border border-white/[0.12] bg-[#080A0B] px-2 text-center text-xs text-[#F3F1EC] focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>
                    <p className="mt-2 text-[10px] leading-relaxed text-[#7D8782]">
                      修改买入筹码、总时长或升盲节奏时，会自动按“起始约100BB、终局约10BB”重新生成推荐盲注级别；也可手动选择预设或编辑级别列表
                    </p>
                  </div>

                  <div className="rounded border border-white/[0.1] bg-[#080A0B]/70 p-3">
                    <div className="text-[11px] font-medium text-[#A1ABA6]">
                      盲注级别列表（前注为每人前注，可填 0 表示无）
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5">
                      {TOURNAMENT_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyTournamentPreset(preset.id)}
                          className={`touch-manipulation h-8 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                            tPreset === preset.id
                              ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E4B8]'
                              : 'border-white/[0.1] bg-[#0C0F11] text-[#949E99] hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      data-testid="tournament-regenerate-levels-btn"
                      onClick={() =>
                        applyTournamentPreset(
                          tPreset === 'custom' ? 'standard' : tPreset
                        )
                      }
                      className="touch-manipulation mt-2 h-8 w-full rounded border border-[#4E7C95]/45 bg-[#0B1418] text-[11px] font-semibold text-[#A9D4E8] hover:border-[#6FA8C4] hover:text-white transition-colors cursor-pointer"
                    >
                      按当前买入/时长重新生成推荐级别
                    </button>

                    <div className="mt-2 max-h-56 overflow-y-auto pr-1">
                      <div className="space-y-1.5">
                        {tLevels.map((level, index) => (
                          <div
                            key={index}
                            className="flex items-center gap-1.5"
                          >
                            <span className="w-12 shrink-0 text-[11px] text-[#9AA5A0]">
                              第{index + 1}级
                            </span>
                            <input
                              type="number"
                              min={1}
                              aria-label={`第 ${index + 1} 级小盲`}
                              value={level.smallBlind}
                              onChange={(e) =>
                                updateTournamentLevel(index, {
                                  smallBlind: Number(e.target.value),
                                })
                              }
                              className="font-mono-num h-8 min-w-0 flex-1 rounded border border-white/[0.12] bg-[#080A0B] px-1 text-center text-xs text-[#F3F1EC] focus:border-[#D4A853] focus:outline-none"
                            />
                            <span className="text-[11px] text-[#66706B]">/</span>
                            <input
                              type="number"
                              min={2}
                              aria-label={`第 ${index + 1} 级大盲`}
                              value={level.bigBlind}
                              onChange={(e) =>
                                updateTournamentLevel(index, {
                                  bigBlind: Number(e.target.value),
                                })
                              }
                              className="font-mono-num h-8 min-w-0 flex-1 rounded border border-white/[0.12] bg-[#080A0B] px-1 text-center text-xs text-[#E8CF96] focus:border-[#D4A853] focus:outline-none"
                            />
                            <span className="w-7 shrink-0 text-right text-[10px] text-[#7D8782]">
                              前注
                            </span>
                            <input
                              type="number"
                              min={0}
                              aria-label={`第 ${index + 1} 级前注`}
                              value={level.ante}
                              onChange={(e) =>
                                updateTournamentLevel(index, {
                                  ante: Number(e.target.value),
                                })
                              }
                              className="font-mono-num h-8 w-14 shrink-0 rounded border border-white/[0.12] bg-[#080A0B] px-1 text-center text-xs text-[#C8D0CC] focus:border-[#D4A853] focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label={`删除第 ${index + 1} 级`}
                              title="删除该级别"
                              disabled={tLevels.length <= 2}
                              onClick={() => removeTournamentLevel(index)}
                              className="flex h-8 w-6 shrink-0 items-center justify-center text-[#6F7A75] hover:text-[#FCA5A5] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="tournament-add-level-btn"
                      onClick={addTournamentLevel}
                      disabled={tLevels.length >= 30}
                      className="touch-manipulation mt-2 h-8 w-full rounded border border-dashed border-white/[0.16] text-[11px] font-medium text-[#A1ABA6] hover:border-white/[0.35] hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      + 添加一级
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded border border-white/[0.1] bg-[#080A0B]/70 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#E8EDE9]">
                        最多补码次数
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#7D8782]">
                        开赛后前 20% 级别为补码与迟到报名共用截止窗口（当前至第{' '}
                        {getLateRegCloseLevel(tLevels.length)} 级结束）
                      </div>
                    </div>
                    <input
                      id="tournament-max-rebuys-input"
                      data-testid="tournament-max-rebuys-input"
                      type="number"
                      min={0}
                      max={20}
                      value={tMaxRebuys}
                      onChange={(e) => setTMaxRebuys(Number(e.target.value))}
                      className="font-mono-num h-8 w-20 shrink-0 rounded border border-white/[0.12] bg-[#080A0B] px-2 text-center text-xs text-[#F3F1EC] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <label
                    htmlFor="tournament-late-reg-checkbox"
                    className="flex items-start gap-2.5 rounded border border-white/[0.08] bg-[#080A0B]/70 px-3 py-2.5 cursor-pointer hover:border-white/[0.16] transition-colors select-none"
                  >
                    <input
                      id="tournament-late-reg-checkbox"
                      data-testid="tournament-late-reg-checkbox"
                      type="checkbox"
                      checked={tAllowLateReg}
                      onChange={(e) => setTAllowLateReg(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-[#101416] accent-[#D4A853] cursor-pointer"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-[#E8EDE9]">
                        允许开赛后进入
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[#838D88]">
                        与补码共用同一截止窗口；关闭则开赛后禁止入场
                      </span>
                    </span>
                  </label>

                  <p className="text-[10px] leading-relaxed text-[#7D8782]">
                    锦标赛无报名阶段：全体进房后由房主统一开赛（AI
                    陪练计入开赛人数）；连续 3 次超时或主动离开判负淘汰；AI
                    陪练仅可在创建牌桌时配置
                  </p>
                </>
              )}

              <button
                type="submit"
                data-testid="confirm-create-room-btn"
                disabled={creating}
                className="touch-manipulation flex h-9 w-full items-center justify-center gap-1.5 rounded bg-[#D4A853] px-4 text-xs font-bold text-[#0F1210] hover:bg-[#E1B968] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{creating ? '创建中...' : '确认创建牌桌'}</span>
              </button>
            </form>
          )}

          {displayError && (
            <p role="alert" className="mt-3 text-xs font-medium text-[#F87171]">
              {displayError}
            </p>
          )}

          {/* Architectural Hairline Table Directory */}
          <div className="mt-1 max-h-80 overflow-y-auto divide-y divide-white/[0.07]">
            {rooms.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#7E8782]">
                暂无活跃牌桌，点击上方「创建牌桌」开设新桌。
              </div>
            ) : (
              rooms.map((room) => (
                <div
                  key={room.roomId}
                  className="flex items-center justify-between gap-3 py-4 px-1 hover:bg-white/[0.02] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openSeatModalForRoom(room.roomId, room.tableName)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="truncate text-sm font-semibold text-[#F3F1EC]">
                        {room.tableName}
                      </span>
                      <span className="font-mono-num shrink-0 text-xs font-bold text-[#D4A853]">
                        {room.roomId}
                      </span>
                      {room.roomMode === 'tournament' && (
                        <span className="shrink-0 rounded border border-[#D4A853]/35 bg-[#D4A853]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#E8CF96]">
                          锦标赛
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8D9792]">
                      <span className="font-mono-num">
                        盲注 {room.smallBlind}/{room.bigBlind}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        初始 {room.startingChips.toLocaleString()}
                      </span>
                      <span aria-hidden="true">·</span>
                      {room.tournament ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            第 {room.tournament.currentLevel}/{room.tournament.levelCount} 级
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {room.tournament.status === 'waiting'
                              ? '等待开赛'
                              : room.tournament.status === 'running'
                                ? '进行中'
                                : '已结束'}
                          </span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-mono-num ${
                              room.turnTimeoutSec === 0 ? 'text-[#8CC9AA]' : ''
                            }`}
                          >
                            {room.turnTimeoutSec === 0
                              ? '不限时'
                              : `${room.turnTimeoutSec ?? 30}s`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              room.allowRebuy === false
                                ? 'text-[#F59E0B] font-medium'
                                : 'text-[#8D9792]'
                            }
                          >
                            {room.allowRebuy === false ? '禁补码' : '可补码'}
                          </span>
                          {room.botAutoReveal && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#8CC9AA] font-medium">AI亮牌</span>
                            </>
                          )}
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-[#B5BEB9]">
                        <Users className="h-3 w-3" aria-hidden="true" />
                        {room.playerCount}
                        {room.tournament ? `/${room.tournament.maxPlayers}` : ''}人
                      </span>
                      {!room.tournament && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{room.phase === 'waiting' ? '等待开局' : '对局中'}</span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`enter-room-btn-${room.roomId}`}
                      onClick={() => openSeatModalForRoom(room.roomId, room.tableName)}
                      className="touch-manipulation h-8 rounded border border-[#D4A853]/40 bg-[#14181B]/90 px-3.5 text-xs font-semibold text-[#E8CF96] hover:border-[#D4A853] hover:bg-[#D4A853] hover:text-[#0F1210] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      进入
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRoom(room.roomId)}
                      aria-label={`删除牌桌 ${room.tableName}`}
                      title="删除牌桌"
                      className="touch-manipulation flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] text-[#8E9893] hover:border-[#DC2626]/50 hover:bg-[#DC2626]/15 hover:text-[#FCA5A5] transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Quiet Footer */}
      <footer className="mx-auto w-full max-w-6xl border-t border-white/[0.06] px-5 py-3.5 sm:px-8 text-center sm:text-left text-xs text-[#6F7873]">
        {isDesktop
          ? '快捷键：F 弃牌 · C / 空格 让牌或跟注 · R 加注 · T 对话 · M 静音'
          : '移动端极简 2D 牌桌模式 · 点击下方按钮操作'}
      </footer>

      {/* Lightweight Pre-Table Seat Registration Popup */}
      <SeatEntryModal
        open={Boolean(pendingSeatRoom)}
        roomId={pendingSeatRoom?.roomId ?? 'CLUB01'}
        tableName={pendingSeatRoom?.tableName ?? '私人牌桌'}
        initialName={initialName || profile?.displayName || ''}
        initialAvatar={profile ? sanitizeAvatar(profile.avatar || avatar) : avatar}
        isAuthenticated={Boolean(profile)}
        onClose={() => setPendingSeatRoom(null)}
        onConfirm={(chosenName, chosenAvatar) => {
          if (!pendingSeatRoom) return;
          const targetId = pendingSeatRoom.roomId;
          setPendingSeatRoom(null);
          onDismissInvite?.();
          onEnterTable(chosenName, targetId, chosenAvatar);
        }}
      />
    </main>
  );
}
