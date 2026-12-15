/* Scoring, turn and history checks for rules.js, store.js and history.js.
   Run from the repo root: node --test
   These files attach to window.Knuffle and only need a stub localStorage. */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

function createStorage() {
  const data = Object.create(null);
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
    clear() {
      Object.keys(data).forEach((key) => delete data[key]);
    }
  };
}

function loadKnuffle() {
  const context = vm.createContext({ localStorage: createStorage(), console });
  context.window = context;
  ["v4/js/rules.js", "v4/js/store.js", "v4/js/history.js"].forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), context, { filename: rel });
  });
  return context.Knuffle;
}

/** The same rotate() app.js uses to pick who starts, and for Play again. */
function loadRotate() {
  const src = fs.readFileSync(path.join(ROOT, "v4/js/app.js"), "utf8");
  const match = src.match(/function rotate\(list, k\) \{[\s\S]*?\n  \}/);
  assert.ok(match, "rotate() not found in v4/js/app.js");
  const context = vm.createContext({});
  vm.runInContext(match[0] + "\nthis.rotate = rotate;", context);
  return context.rotate;
}

const K = loadKnuffle();
const rotate = loadRotate();

/** Copy a value out of the game sandbox so deepEqual can compare it. */
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function sheet(values) {
  const entries = {};
  Object.keys(values).forEach((id) => {
    const value = values[id];
    if (value === "x") entries[id] = { points: 0, scratched: true };
    else entries[id] = { points: value, scratched: false };
  });
  return K.rules.scoreSheet(entries);
}

function allScratched(overrides) {
  const values = {};
  K.rules.BOXES.forEach((box) => { values[box.id] = "x"; });
  return Object.assign(values, overrides || {});
}

function finishedGame(id, teams, scored, finishedAt) {
  const log = [];
  K.rules.BOXES.forEach((box) => {
    teams.forEach((_, team) => {
      const points = scored[team][box.id];
      if (points === undefined) log.push({ team: team, box: box.id, points: 0, scratched: true });
      else log.push({ team: team, box: box.id, points: points, scratched: false });
    });
  });
  const game = K.store.sanitize({
    version: 4,
    id: id,
    teams: teams,
    log: log,
    startedAt: finishedAt - 1000,
    finishedAt: finishedAt
  });
  assert.ok(game, id + " did not sanitize");
  assert.equal(K.store.isOverOf(game), true);
  return game;
}

function valid(boxId, points, scratched) {
  return K.rules.isValidEntry(K.rules.BOX_BY_ID[boxId], points, scratched);
}

test.describe("Knuffle calculation logic", { concurrency: false }, () => {
  test.beforeEach(() => {
    K.history.clear();
    K.store.endGame();
  });

  test("TC1 bonus reached exactly at 63", () => {
    assert.deepEqual(plain(sheet(allScratched({
      ones: 3,
      twos: 6,
      threes: 9,
      fours: 12,
      fives: 15,
      sixes: 18,
      threeKind: 22,
      fullHouse: 25,
      kortStraat: 30,
      knuffle: 50,
      chance: 24
    }))), { upper: 63, bonus: 35, lower: 151, total: 249, filled: 13 });
  });

  test("TC2 one short of the bonus", () => {
    assert.deepEqual(plain(sheet(allScratched({
      ones: 2,
      twos: 6,
      threes: 9,
      fours: 12,
      fives: 15,
      sixes: 18
    }))), { upper: 62, bonus: 0, lower: 0, total: 62, filled: 13 });
  });

  test("TC3 highest possible sheet", () => {
    assert.deepEqual(plain(sheet({
      ones: 5,
      twos: 10,
      threes: 15,
      fours: 20,
      fives: 25,
      sixes: 30,
      threeKind: 30,
      fourKind: 30,
      fullHouse: 25,
      kortStraat: 30,
      langStraat: 40,
      knuffle: 50,
      chance: 30
    })), { upper: 105, bonus: 35, lower: 235, total: 375, filled: 13 });
  });

  test("TC4 everything scratched", () => {
    assert.deepEqual(plain(sheet(allScratched())), { upper: 0, bonus: 0, lower: 0, total: 0, filled: 13 });
  });

  test("TC5 part-filled sheets", () => {
    assert.deepEqual(plain(sheet({
      sixes: 24,
      fives: 20,
      fours: 16,
      threeKind: 17
    })), { upper: 60, bonus: 0, lower: 17, total: 77, filled: 4 });

    assert.deepEqual(plain(sheet({
      sixes: 30,
      fives: 25,
      fours: 12
    })), { upper: 67, bonus: 35, lower: 0, total: 102, filled: 3 });
  });

  test("TC6 entry validation", () => {
    assert.equal(valid("threes", 7, false), false);
    assert.equal(valid("ones", 0, false), false);
    assert.equal(valid("ones", 0, true), true);
    assert.equal(valid("ones", 3, true), false);
    assert.equal(valid("fullHouse", 25, false), true);
    assert.equal(valid("fullHouse", 20, false), false);
    assert.equal(valid("chance", 4, false), false);
    assert.equal(valid("chance", 5, false), true);
    assert.equal(valid("chance", 30, false), true);
    assert.equal(valid("chance", 31, false), false);
    assert.equal(valid("sixes", 30, false), true);
    assert.equal(valid("sixes", 36, false), false);
    assert.equal(valid("knuffle", 50, false), true);
    assert.equal(valid("threeKind", 0, false), false);

    assert.deepEqual(plain(K.rules.optionsFor(K.rules.BOX_BY_ID.fours)), [4, 8, 12, 16, 20]);
    assert.deepEqual(plain(K.rules.optionsFor(K.rules.BOX_BY_ID.kortStraat)), [30]);
    assert.deepEqual(plain(K.rules.optionsFor(K.rules.BOX_BY_ID.chance)), Array.from({ length: 26 }, (_, i) => i + 5));
  });

  test("TC7 turns, refusals, undo and game over", () => {
    K.store.newGame([
      { name: "Owls", color: "peach" },
      { name: "Foxes", color: "mint" },
      { name: "Bears", color: "sky" }
    ]);
    assert.equal(K.store.currentTeam(), 0);
    assert.equal(K.store.round(), 1);
    assert.equal(K.store.isOver(), false);

    ["ones", "ones", "ones", "twos", "twos", "twos", "threes"].forEach((box, i) => {
      const face = box === "ones" ? 1 : box === "twos" ? 2 : 3;
      assert.ok(K.store.score(box, face, false), "score " + i);
    });
    assert.equal(K.store.game.log.length, 7);
    assert.equal(K.store.currentTeam(), 1);
    assert.equal(K.store.round(), 3);

    assert.equal(K.store.score("ones", 1, false), null);
    assert.equal(K.store.score("threes", 4, false), null);
    assert.equal(K.store.game.log.length, 7);

    const removed = K.store.undo();
    assert.equal(removed.team, 0);
    assert.equal(removed.box, "threes");
    assert.equal(K.store.game.log.length, 6);
    assert.equal(K.store.currentTeam(), 0);

    while (K.store.game.log.length < 39) {
      const entries = K.store.entriesFor(K.store.currentTeam());
      const box = K.rules.BOXES.filter((b) => !entries[b.id])[0];
      assert.ok(box);
      assert.ok(K.store.score(box.id, K.rules.optionsFor(box)[0], false));
    }
    assert.equal(K.store.game.log.length, 39);
    assert.equal(K.store.isOver(), true);
    assert.equal(K.store.round(), 13);
    assert.ok(K.store.game.finishedAt);
    assert.equal(K.history.list().length, 1);

    K.store.undo();
    assert.equal(K.store.isOver(), false);
    assert.equal(K.store.game.finishedAt, undefined);
    assert.equal(K.history.list().length, 0);
  });

  test("TC8 ties in the standings", () => {
    const game = finishedGame("tie-game", [
      { name: "Owls", color: "peach" },
      { name: "Foxes", color: "mint" },
      { name: "Bears", color: "sky" }
    ], [
      { chance: 20 },
      { chance: 25 },
      { chance: 25 }
    ], 3000);
    assert.deepEqual(
      plain(K.store.standingsOf(game).map((r) => [r.team, r.total, r.place, r.tied])),
      [[1, 25, 1, true], [2, 25, 1, true], [0, 20, 3, false]]
    );
  });

  test("TC9 sanitize rejects bad data", () => {
    assert.equal(K.store.sanitize({
      version: 4,
      teams: [
        { name: "Owls", color: "peach" },
        { name: "Foxes", color: "mint" }
      ],
      log: [{ team: 1, box: "ones", points: 1, scratched: false }],
      startedAt: 1
    }), null);

    assert.equal(K.store.sanitize({
      version: 4,
      teams: [{ name: "Owls", color: "peach" }],
      log: [{ team: 0, box: "threes", points: 4, scratched: false }],
      startedAt: 1
    }), null);

    assert.equal(K.store.sanitize({
      version: 4,
      teams: [
        { name: "Owls", color: "peach" },
        { name: "Foxes", color: "mint" },
        { name: "Bears", color: "sky" },
        { name: "Owls", color: "lilac" },
        { name: "Foxes", color: "peach" }
      ],
      log: [],
      startedAt: 1
    }), null);

    const cleaned = K.store.sanitize({
      version: 4,
      teams: [{ name: "  Owls with a very long team name here  ", color: "red" }],
      log: [],
      startedAt: 1
    });
    assert.ok(cleaned);
    assert.equal(cleaned.teams[0].name, "Owls with a very long te");
    assert.equal(cleaned.teams[0].name.length, 24);
    assert.equal(cleaned.teams[0].color, "peach");
  });

  test("TC10 history stats", () => {
    const g1 = finishedGame("g1", [
      { name: "Owls", color: "peach" },
      { name: "Foxes", color: "mint" }
    ], [
      { knuffle: 50, chance: 20 },
      { chance: 30 }
    ], 1000);
    const g2 = finishedGame("g2", [
      { name: "owls", color: "peach" },
      { name: "Foxes", color: "mint" }
    ], [
      { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 },
      { chance: 30 }
    ], 2000);
    const g3 = finishedGame("g3", [
      { name: "Owls", color: "peach" }
    ], [
      { chance: 10 }
    ], 3000);

    assert.deepEqual(plain(K.store.scoresOf(g1).map((s) => s.total)), [70, 30]);
    assert.deepEqual(plain(K.store.scoresOf(g2).map((s) => s.total)), [98, 30]);
    assert.equal(K.store.scoresOf(g2)[0].upper, 63);
    assert.equal(K.store.scoresOf(g2)[0].bonus, 35);
    assert.deepEqual(plain(K.store.scoresOf(g3).map((s) => s.total)), [10]);

    K.history.upsert(g1);
    K.history.upsert(g2);
    K.history.upsert(g3);

    const stats = K.history.teamStats();
    assert.deepEqual(plain(stats.map((s) => s.name)), ["Owls", "Foxes"]);
    assert.deepEqual(pick(stats[0]), {
      name: "Owls", games: 3, multiGames: 2, wins: 2, average: 59,
      best: 98, knuffles: 1, bonuses: 1, winRate: 100, bonusRate: 33
    });
    assert.deepEqual(pick(stats[1]), {
      name: "Foxes", games: 2, multiGames: 2, wins: 0, average: 30,
      best: 30, knuffles: 0, bonuses: 0, winRate: 0, bonusRate: 0
    });

    assert.equal(K.history.highScore().total, 98);
    assert.equal(K.history.highScore().name, "Owls");
    assert.equal(K.history.displayName("owls"), "Owls");
    assert.equal(K.history.displayName("OWLS"), "Owls");
    assert.equal(K.history.displayName("Foxes"), "Foxes");
    assert.equal(K.history.bestBefore("OWLS"), 98);
    assert.equal(K.history.bestBefore("Nobody"), null);
    assert.deepEqual(plain(K.history.recentNames(8)), ["Owls", "Foxes"]);
    assert.deepEqual(plain(K.history.importJson(K.history.exportJson())), { added: 0, skipped: 3 });
    assert.throws(
      () => K.history.importJson('{"x":1}'),
      (err) => err && err.name === "Error" && err.message === "Not a Knuffle backup"
    );
  });

  test("displayName uses the most recent spelling", () => {
    const older = finishedGame("old-owls", [
      { name: "Owls", color: "peach" }
    ], [{ chance: 20 }], 1000);
    const newer = finishedGame("new-owls", [
      { name: "owls", color: "peach" }
    ], [{ chance: 5 }], 2000);
    K.history.upsert(older);
    K.history.upsert(newer);
    assert.equal(K.history.displayName("Owls"), "owls");
    assert.equal(K.history.displayName("OWLS"), "owls");
    assert.equal(K.history.highScore().total, 20);
    assert.equal(K.history.highScore().name, "owls");
    assert.deepEqual(plain(K.history.recentNames(8)), ["owls"]);
  });

  test("TC11 turn order at start and play again", () => {
    const listed = [
      { name: "Owls", color: "peach" },
      { name: "Foxes", color: "mint" },
      { name: "Bears", color: "sky" }
    ];
    const first = rotate(listed, 2);
    assert.deepEqual(plain(first.map((t) => t.name)), ["Bears", "Owls", "Foxes"]);
    assert.deepEqual(plain(first.map((t) => t.color)), ["sky", "peach", "mint"]);
    const again = rotate(first, 1);
    assert.deepEqual(plain(again.map((t) => t.name)), ["Owls", "Foxes", "Bears"]);
    assert.deepEqual(plain(again.map((t) => t.color)), ["peach", "mint", "sky"]);
  });
});

function pick(stat) {
  return {
    name: stat.name,
    games: stat.games,
    multiGames: stat.multiGames,
    wins: stat.wins,
    average: stat.average,
    best: stat.best,
    knuffles: stat.knuffles,
    bonuses: stat.bonuses,
    winRate: stat.winRate,
    bonusRate: stat.bonusRate
  };
}
