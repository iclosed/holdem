import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addPlayerToTable,
  createTableState,
  startNewHand,
} from './pokerEngine';
import {
  createDefaultTournamentConfig,
  generateTournamentBlindLevels,
  getLateRegCloseLevel,
  getRecommendedLevelCount,
  isLateEntryWindowOpen,
  isRebuyWindowOpen,
  regenerateTournamentBlindLevels,
  sanitizeTournamentConfig,
} from './tournament';

test('default tournament schedule follows the ~100BB -> ~10BB recommendation', () => {
  const config = createDefaultTournamentConfig();
  assert.equal(config.blindLevels.length, 10);
  assert.deepEqual(config.blindLevels[0], {
    smallBlind: 10,
    bigBlind: 20,
    ante: 0,
  });
  assert.deepEqual(config.blindLevels[1], {
    smallBlind: 13,
    bigBlind: 26,
    ante: 0,
  });
  assert.deepEqual(config.blindLevels[2], {
    smallBlind: 17,
    bigBlind: 35,
    ante: 4,
  });
  assert.deepEqual(config.blindLevels[3], {
    smallBlind: 22,
    bigBlind: 45,
    ante: 5,
  });
  const last = config.blindLevels[config.blindLevels.length - 1];
  assert.ok(last.bigBlind >= config.buyIn / 20);
  assert.ok(last.bigBlind <= config.buyIn / 8);
});

test('blind generation scales levels and presets predictably', () => {
  assert.equal(
    getRecommendedLevelCount({
      durationMinutes: 20,
      blindMode: 'time',
      levelDurationMinutes: 2,
      handsPerLevel: 4,
    }),
    10
  );
  assert.equal(
    getRecommendedLevelCount({
      durationMinutes: 20,
      blindMode: 'hands',
      levelDurationMinutes: 2,
      handsPerLevel: 4,
    }),
    10
  );
  const config = createDefaultTournamentConfig();
  assert.equal(regenerateTournamentBlindLevels(config, 'turbo').length, 6);
  assert.equal(regenerateTournamentBlindLevels(config, 'slow').length, 15);
  assert.equal(regenerateTournamentBlindLevels(config, 'ten-levels').length, 10);
  const custom = generateTournamentBlindLevels({ buyIn: 5000, levelCount: 8 });
  assert.equal(custom.length, 8);
  for (let i = 0; i < custom.length; i += 1) {
    assert.ok(custom[i].bigBlind > custom[i].smallBlind);
    if (i > 0) {
      assert.ok(custom[i].bigBlind > custom[i - 1].bigBlind);
    }
  }
});

test('late registration and rebuy windows share the first 20% of levels', () => {
  assert.equal(getLateRegCloseLevel(10), 2);
  assert.equal(getLateRegCloseLevel(2), 1);
  assert.equal(getLateRegCloseLevel(15), 3);
  const config = { ...createDefaultTournamentConfig(), maxRebuys: 2 };
  assert.equal(isLateEntryWindowOpen(config, 1), true);
  assert.equal(isLateEntryWindowOpen(config, 2), true);
  assert.equal(isLateEntryWindowOpen(config, 3), false);
  assert.equal(isRebuyWindowOpen(config, 2), true);
  assert.equal(isRebuyWindowOpen(config, 3), false);
  assert.equal(
    isRebuyWindowOpen({ ...config, maxRebuys: 0 }, 1),
    false
  );
});

test('tournament config validation rejects impossible setups', () => {
  const config = createDefaultTournamentConfig();
  assert.equal(sanitizeTournamentConfig(config).ok, true);
  assert.equal(config.botCount, 0);

  const withBots = sanitizeTournamentConfig({
    ...config,
    maxPlayers: 5,
    botCount: 3,
  });
  assert.equal(withBots.ok, true);
  if (withBots.ok) assert.equal(withBots.config.botCount, 3);

  const tooManyBots = sanitizeTournamentConfig({
    ...config,
    maxPlayers: 5,
    botCount: 5,
  });
  assert.equal(tooManyBots.ok, false);

  const badPlayers = sanitizeTournamentConfig({
    ...config,
    minPlayers: 8,
    maxPlayers: 4,
  });
  assert.equal(badPlayers.ok, false);

  const badBlind = sanitizeTournamentConfig({
    ...config,
    blindLevels: [{ smallBlind: 20, bigBlind: 10, ante: 0 }],
  });
  assert.equal(badBlind.ok, false);

  const lowBuyIn = sanitizeTournamentConfig({
    ...config,
    buyIn: 100,
    blindLevels: [
      { smallBlind: 100, bigBlind: 200, ante: 0 },
      { smallBlind: 200, bigBlind: 400, ante: 0 },
    ],
  });
  assert.equal(lowBuyIn.ok, false);
});

test('ante is posted before blinds and all-in ante players still hold cards', () => {
  const table = createTableState('TOUR_ANTE', 10, 20, 2000, 30, false, false, 5, 'tournament');
  addPlayerToTable(table, { id: 'p1', name: 'A', chips: 3 });
  addPlayerToTable(table, { id: 'p2', name: 'B' });
  addPlayerToTable(table, { id: 'p3', name: 'C' });
  const result = startNewHand(table, () => 0.4, 1000);
  assert.equal(result.ok, true);
  assert.equal(table.ante, 5);
  assert.equal(table.pot, 43);
  const p1 = table.players.find((p) => p.id === 'p1')!;
  assert.equal(p1.chips, 0);
  assert.equal(p1.allIn, true);
  assert.equal(p1.inHand, true);
  assert.equal(p1.holeCards.length, 2);
  assert.equal(p1.totalContributed, 3);
  assert.ok(table.currentPotTimeline.some((pt) => pt.actionType === 'ante'));
});
