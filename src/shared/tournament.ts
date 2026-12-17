import type {
  TournamentBlindLevel,
  TournamentBlindMode,
  TournamentConfig,
} from './types';

export type TournamentPreset = 'standard' | 'turbo' | 'slow' | 'ten-levels';

export const TOURNAMENT_LIMITS = {
  minBuyIn: 100,
  maxBuyIn: 200_000,
  minPlayers: 2,
  maxPlayers: 22,
  minDurationMinutes: 5,
  maxDurationMinutes: 600,
  minLevelDurationMinutes: 1,
  maxLevelDurationMinutes: 60,
  minHandsPerLevel: 1,
  maxHandsPerLevel: 50,
  minLevels: 2,
  maxLevels: 30,
  minRebuys: 0,
  maxRebuys: 20,
  maxChips: 10_000_000,
} as const;

const clampInt = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Math.floor(value)));

function roundBigBlind(value: number): number {
  if (value < 30) return Math.max(2, Math.round(value));
  if (value < 100) return Math.max(2, Math.round(value / 5) * 5);
  if (value < 1_000) return Math.max(2, Math.round(value / 10) * 10);
  if (value < 10_000) return Math.max(2, Math.round(value / 50) * 50);
  return Math.max(2, Math.round(value / 100) * 100);
}

/**
 * Approximates the reference UI's "starting ~100BB, ending ~10BB" structure.
 * For the default 2,000 buy-in / 10 levels this yields 10/20, 13/26, 17/35, 22/45...
 */
export function generateTournamentBlindLevels(params: {
  buyIn: number;
  levelCount: number;
  endBigBlinds?: number;
}): TournamentBlindLevel[] {
  const buyIn = Math.max(
    TOURNAMENT_LIMITS.minBuyIn,
    Math.floor(Number(params.buyIn) || 2000)
  );
  const levelCount = clampInt(
    Number(params.levelCount) || 10,
    TOURNAMENT_LIMITS.minLevels,
    TOURNAMENT_LIMITS.maxLevels
  );
  const endBigBlinds = Math.max(2, params.endBigBlinds ?? 10);

  const startBB = roundBigBlind(buyIn / 100);
  const endBB = Math.max(startBB * 2, buyIn / endBigBlinds);
  const growth = levelCount > 1 ? Math.pow(endBB / startBB, 1 / (levelCount - 1)) : 1;

  const levels: TournamentBlindLevel[] = [];
  for (let i = 0; i < levelCount; i += 1) {
    const rawSmallBlind = (startBB * Math.pow(growth, i)) / 2;
    const smallBlind = Math.max(1, Math.round(rawSmallBlind));
    let bigBlind = i === 0 ? startBB : roundBigBlind(smallBlind * 2);
    if (bigBlind <= smallBlind) bigBlind = smallBlind + 1;
    // Keep the very first level aligned with a clean 100BB starting stack.
    if (i === 0) {
      bigBlind = Math.max(2, startBB);
    }
    const ante = i >= 2 ? Math.max(1, Math.floor(smallBlind / 4)) : 0;
    levels.push({
      smallBlind: Math.min(smallBlind, TOURNAMENT_LIMITS.maxChips - 1),
      bigBlind: Math.min(bigBlind, TOURNAMENT_LIMITS.maxChips),
      ante: Math.min(ante, TOURNAMENT_LIMITS.maxChips),
    });
  }
  return levels;
}

export function getRecommendedLevelCount(params: {
  durationMinutes: number;
  blindMode: TournamentBlindMode;
  levelDurationMinutes: number;
  handsPerLevel: number;
  preset?: TournamentPreset;
}): number {
  const durationMinutes = Math.max(1, Number(params.durationMinutes) || 20);
  const blindMode: TournamentBlindMode =
    params.blindMode === 'hands' ? 'hands' : 'time';
  const pace =
    blindMode === 'time'
      ? durationMinutes / Math.max(1, Number(params.levelDurationMinutes) || 2)
      : // A quick online table plays roughly two hands per minute.
        (durationMinutes * 2) / Math.max(1, Number(params.handsPerLevel) || 4);
  const base = clampInt(Math.round(pace), TOURNAMENT_LIMITS.minLevels, TOURNAMENT_LIMITS.maxLevels);

  switch (params.preset ?? 'standard') {
    case 'turbo':
      return clampInt(Math.floor(base * 0.65), 3, TOURNAMENT_LIMITS.maxLevels);
    case 'slow':
      return clampInt(Math.ceil(base * 1.5), 4, TOURNAMENT_LIMITS.maxLevels);
    case 'ten-levels':
      return 10;
    default:
      return base;
  }
}

export function createDefaultTournamentConfig(): TournamentConfig {
  const pacing = {
    buyIn: 2000,
    durationMinutes: 20,
    blindMode: 'time' as TournamentBlindMode,
    levelDurationMinutes: 2,
    handsPerLevel: 4,
  };
  const levelCount = getRecommendedLevelCount(pacing);
  return {
    buyIn: pacing.buyIn,
    durationMinutes: pacing.durationMinutes,
    minPlayers: 2,
    maxPlayers: 9,
    blindMode: pacing.blindMode,
    levelDurationMinutes: pacing.levelDurationMinutes,
    handsPerLevel: pacing.handsPerLevel,
    blindLevels: generateTournamentBlindLevels({
      buyIn: pacing.buyIn,
      levelCount,
    }),
    maxRebuys: 0,
    allowLateRegistration: false,
    botCount: 0,
  };
}

export function regenerateTournamentBlindLevels(
  config: Pick<
    TournamentConfig,
    | 'buyIn'
    | 'durationMinutes'
    | 'blindMode'
    | 'levelDurationMinutes'
    | 'handsPerLevel'
  >,
  preset: TournamentPreset = 'standard'
): TournamentBlindLevel[] {
  const levelCount = getRecommendedLevelCount({ ...config, preset });
  const endBigBlinds = preset === 'turbo' ? 8 : preset === 'slow' ? 12 : 10;
  return generateTournamentBlindLevels({
    buyIn: config.buyIn,
    levelCount,
    endBigBlinds,
  });
}

/** Re-entry / late-registration closes at the end of the first 20% of levels (at least level 1). */
export function getLateRegCloseLevel(levelCount: number): number {
  return Math.max(1, Math.ceil(Math.max(1, levelCount) * 0.2));
}

export function isLateEntryWindowOpen(
  config: Pick<TournamentConfig, 'blindLevels'>,
  currentLevel: number
): boolean {
  return (
    currentLevel > 0 &&
    currentLevel <= getLateRegCloseLevel(config.blindLevels.length)
  );
}

export function isRebuyWindowOpen(
  config: Pick<TournamentConfig, 'blindLevels' | 'maxRebuys'>,
  currentLevel: number
): boolean {
  return config.maxRebuys > 0 && isLateEntryWindowOpen(config, currentLevel);
}

export function sanitizeTournamentConfig(
  raw: unknown
): { ok: true; config: TournamentConfig } | { ok: false; error: string } {
  const defaults = createDefaultTournamentConfig();
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const readInt = (
    key: string,
    fallback: number,
    min: number,
    max: number,
    label: string
  ): { ok: true; value: number } | { ok: false; error: string } => {
    const rawValue = obj[key];
    const value =
      rawValue === undefined || rawValue === null || rawValue === ''
        ? fallback
        : Number(rawValue);
    if (!Number.isFinite(value)) {
      return { ok: false, error: `${label}格式无效` };
    }
    const intValue = Math.floor(value);
    if (intValue < min || intValue > max) {
      return { ok: false, error: `${label}需在 ${min}–${max} 之间` };
    }
    return { ok: true, value: intValue };
  };

  const buyIn = readInt(
    'buyIn',
    defaults.buyIn,
    TOURNAMENT_LIMITS.minBuyIn,
    TOURNAMENT_LIMITS.maxBuyIn,
    '固定买入'
  );
  if (!buyIn.ok) return buyIn;

  const durationMinutes = readInt(
    'durationMinutes',
    defaults.durationMinutes,
    TOURNAMENT_LIMITS.minDurationMinutes,
    TOURNAMENT_LIMITS.maxDurationMinutes,
    '整场总时长'
  );
  if (!durationMinutes.ok) return durationMinutes;

  const minPlayers = readInt(
    'minPlayers',
    defaults.minPlayers,
    TOURNAMENT_LIMITS.minPlayers,
    TOURNAMENT_LIMITS.maxPlayers,
    '最少开赛人数'
  );
  if (!minPlayers.ok) return minPlayers;

  const maxPlayers = readInt(
    'maxPlayers',
    defaults.maxPlayers,
    TOURNAMENT_LIMITS.minPlayers,
    TOURNAMENT_LIMITS.maxPlayers,
    '参赛人数上限'
  );
  if (!maxPlayers.ok) return maxPlayers;
  if (minPlayers.value > maxPlayers.value) {
    return { ok: false, error: '最少开赛人数不能大于参赛人数上限' };
  }

  const botCount = readInt(
    'botCount',
    defaults.botCount,
    0,
    maxPlayers.value - 1,
    'AI 陪练数量'
  );
  if (!botCount.ok) return botCount;

  const blindMode: TournamentBlindMode =
    obj.blindMode === 'hands' ? 'hands' : 'time';

  const levelDurationMinutes = readInt(
    'levelDurationMinutes',
    defaults.levelDurationMinutes,
    TOURNAMENT_LIMITS.minLevelDurationMinutes,
    TOURNAMENT_LIMITS.maxLevelDurationMinutes,
    '每级盲注时长'
  );
  if (!levelDurationMinutes.ok) return levelDurationMinutes;

  const handsPerLevel = readInt(
    'handsPerLevel',
    defaults.handsPerLevel,
    TOURNAMENT_LIMITS.minHandsPerLevel,
    TOURNAMENT_LIMITS.maxHandsPerLevel,
    '每级盲注手数'
  );
  if (!handsPerLevel.ok) return handsPerLevel;

  const maxRebuys = readInt(
    'maxRebuys',
    defaults.maxRebuys,
    TOURNAMENT_LIMITS.minRebuys,
    TOURNAMENT_LIMITS.maxRebuys,
    '最多补码次数'
  );
  if (!maxRebuys.ok) return maxRebuys;

  const allowLateRegistration = obj.allowLateRegistration === true;

  let blindLevels: TournamentBlindLevel[];
  if (Array.isArray(obj.blindLevels) && obj.blindLevels.length > 0) {
    if (
      obj.blindLevels.length < TOURNAMENT_LIMITS.minLevels ||
      obj.blindLevels.length > TOURNAMENT_LIMITS.maxLevels
    ) {
      return {
        ok: false,
        error: `盲注级别数量需在 ${TOURNAMENT_LIMITS.minLevels}–${TOURNAMENT_LIMITS.maxLevels} 级之间`,
      };
    }
    blindLevels = [];
    for (let i = 0; i < obj.blindLevels.length; i += 1) {
      const item = obj.blindLevels[i];
      if (!item || typeof item !== 'object') {
        return { ok: false, error: `第 ${i + 1} 级盲注配置无效` };
      }
      const levelObj = item as Record<string, unknown>;
      const sb = Number(levelObj.smallBlind);
      const bb = Number(levelObj.bigBlind);
      const anteRaw = levelObj.ante === undefined ? 0 : Number(levelObj.ante);
      if (
        !Number.isFinite(sb) ||
        !Number.isFinite(bb) ||
        !Number.isFinite(anteRaw)
      ) {
        return { ok: false, error: `第 ${i + 1} 级盲注配置无效` };
      }
      const smallBlind = Math.floor(sb);
      const bigBlind = Math.floor(bb);
      const ante = Math.floor(anteRaw);
      if (
        smallBlind < 1 ||
        bigBlind <= smallBlind ||
        ante < 0 ||
        bigBlind > TOURNAMENT_LIMITS.maxChips ||
        ante > TOURNAMENT_LIMITS.maxChips
      ) {
        return {
          ok: false,
          error: `第 ${i + 1} 级盲注需满足大盲大于小盲，且数值在合理范围内`,
        };
      }
      blindLevels.push({ smallBlind, bigBlind, ante });
    }
  } else {
    const levelCount = getRecommendedLevelCount({
      durationMinutes: durationMinutes.value,
      blindMode,
      levelDurationMinutes: levelDurationMinutes.value,
      handsPerLevel: handsPerLevel.value,
    });
    blindLevels = generateTournamentBlindLevels({
      buyIn: buyIn.value,
      levelCount,
    });
  }

  if (buyIn.value < blindLevels[0].bigBlind * 5) {
    return {
      ok: false,
      error: '固定买入过低：初始筹码至少应为第 1 级大盲的 5 倍',
    };
  }

  return {
    ok: true,
    config: {
      buyIn: buyIn.value,
      durationMinutes: durationMinutes.value,
      minPlayers: minPlayers.value,
      maxPlayers: maxPlayers.value,
      blindMode,
      levelDurationMinutes: levelDurationMinutes.value,
      handsPerLevel: handsPerLevel.value,
      blindLevels,
      maxRebuys: maxRebuys.value,
      allowLateRegistration,
      botCount: botCount.value,
    },
  };
}
