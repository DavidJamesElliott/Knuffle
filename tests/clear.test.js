/* Clear and refill checks for store.js. Run from the repo root: node --test */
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
    }
  };
}

function loadKnuffle() {
  const storage = createStorage();
  const context = vm.createContext({ localStorage: storage, console });
  context.window = context;
  ["v4/js/rules.js", "v4/js/store.js", "v4/js/history.js"].forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), context, { filename: rel });
  });
  return { K: context.Knuffle, storage };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function teams3() {
  return [
    { name: "Owls", color: "peach" },
    { name: "Foxes", color: "mint" },
    { name: "Bears", color: "sky" }
  ];
}

function assertStandardLog(game) {
  assert.equal(game.refill, undefined);
  game.log.forEach((entry, i) => {
    assert.equal(entry.team, i % game.teams.length);
  });
}

function fillRest(K) {
  while (!K.store.isOver()) {
    const entries = K.store.entriesFor(K.store.currentTeam());
    const box = K.rules.BOXES.filter((b) => !entries[b.id])[0];
    assert.ok(box);
    assert.ok(K.store.score(box.id, 0, true));
  }
}

test.describe("Clearing a filled box", { concurrency: false }, () => {
  let K;
  let storage;

  test.beforeEach(() => {
    ({ K, storage } = loadKnuffle());
    K.history.clear();
    K.store.endGame();
  });

  test("clearing the last turn is the same as undo", () => {
    K.store.newGame(teams3());
    assert.ok(K.store.score("ones", 2, false));
    assert.ok(K.store.score("ones", 3, false));
    assert.equal(K.store.currentTeam(), 2);

    const result = K.store.clear(1, "ones");
    assert.equal(result.kind, "last");
    assert.equal(result.entry.team, 1);
    assert.equal(result.entry.box, "ones");
    assert.equal(K.store.game.log.length, 1);
    assert.equal(K.store.currentTeam(), 1);
    assert.equal(K.store.refill(), null);
    assert.equal(K.store.entriesFor(1).ones, undefined);
    assert.equal(K.store.scores()[1].total, 0);
    assertStandardLog(K.store.game);
  });

  test("clearing an earlier turn keeps other scores and returns the turn after refill", () => {
    K.store.newGame(teams3());
    assert.ok(K.store.score("ones", 3, false));
    assert.ok(K.store.score("twos", 6, false));
    assert.ok(K.store.score("threes", 9, false));
    assert.ok(K.store.score("fours", 8, false));
    assert.equal(K.store.currentTeam(), 1);
    assert.equal(K.store.round(), 2);

    const foxesBefore = plain(K.store.entriesFor(1));
    const bearsBefore = plain(K.store.entriesFor(2));
    const result = K.store.clear(0, "ones");
    assert.equal(result.kind, "earlier");
    assert.equal(K.store.currentTeam(), 0);
    assert.equal(K.store.isOver(), false);
    assert.ok(K.store.refill());
    assert.equal(K.store.refill().team, 0);
    assert.equal(K.store.entriesFor(0).ones, undefined);
    assert.equal(K.store.scores()[0].total, 8);
    assert.equal(K.store.scores()[0].upper, 8);
    assert.deepEqual(plain(K.store.entriesFor(1)), foxesBefore);
    assert.deepEqual(plain(K.store.entriesFor(2)), bearsBefore);
    assert.equal(K.store.currentTeam(), 0);
    assert.equal(K.store.entriesFor(1).chance, undefined);

    assert.ok(K.store.score("sixes", 12, false));
    assert.equal(K.store.refill(), null);
    assert.equal(K.store.currentTeam(), 1);
    assert.equal(K.store.entriesFor(0).ones, undefined);
    assert.equal(K.store.entriesFor(0).sixes.points, 12);
    assert.equal(K.store.entriesFor(0).fours.points, 8);
    assert.equal(K.store.scores()[0].total, 20);
    assert.deepEqual(plain(K.store.entriesFor(1)), foxesBefore);
    assert.deepEqual(plain(K.store.entriesFor(2)), bearsBefore);
    assert.equal(K.store.game.log.length, 4);
    assertStandardLog(K.store.game);
    assert.equal(K.store.canUndoReplacement(), true);

    const undone = K.store.undoReplacement();
    assert.equal(undone.box, "sixes");
    assert.equal(K.store.currentTeam(), 0);
    assert.ok(K.store.refill());
    assert.ok(K.store.score("fives", 10, false));
    assert.equal(K.store.currentTeam(), 1);
    assertStandardLog(K.store.game);
  });

  test("clearing a scratched box updates totals and bonus", () => {
    K.store.newGame([
      { name: "Owls", color: "peach" },
      { name: "Foxes", color: "mint" }
    ]);
    ["ones", "ones", "twos", "twos", "threes", "threes", "fours", "fours", "fives", "fives", "sixes", "sixes"].forEach((box, i) => {
      const team = i % 2;
      if (team === 0) {
        const face = K.rules.BOX_BY_ID[box].face;
        assert.ok(K.store.score(box, face * 3, false));
      } else {
        assert.ok(K.store.score(box, 0, true));
      }
    });
    assert.equal(K.store.scores()[0].upper, 63);
    assert.equal(K.store.scores()[0].bonus, 35);
    assert.equal(K.store.currentTeam(), 0);

    const result = K.store.clear(0, "sixes");
    assert.equal(result.kind, "earlier");
    assert.equal(K.store.scores()[0].upper, 45);
    assert.equal(K.store.scores()[0].bonus, 0);
    assert.equal(K.store.currentTeam(), 0);
    assert.equal(K.store.isOver(), false);

    assert.ok(K.store.score("sixes", 0, true));
    assert.equal(K.store.entriesFor(0).sixes.scratched, true);
    assert.equal(K.store.scores()[0].bonus, 0);
    assert.equal(K.store.currentTeam(), 0);
    assertStandardLog(K.store.game);

    K.store.clear(1, "ones");
    assert.equal(K.store.entriesFor(1).ones, undefined);
    assert.equal(K.store.scores()[1].total, 0);
    assert.ok(K.store.score("chance", 18, false));
    assert.equal(K.store.entriesFor(1).chance.points, 18);
    assert.equal(K.store.scores()[1].total, 18);
    assertStandardLog(K.store.game);
  });

  test("sanitize and reload keep a mid-refill game", () => {
    K.store.newGame(teams3());
    assert.ok(K.store.score("ones", 1, false));
    assert.ok(K.store.score("ones", 2, false));
    assert.ok(K.store.score("ones", 3, false));
    assert.ok(K.store.score("twos", 4, false));
    K.store.clear(0, "ones");

    const saved = JSON.parse(storage.getItem("knuffle.v4.game"));
    assert.ok(saved.refill);
    const cleaned = K.store.sanitize(saved);
    assert.ok(cleaned);
    assert.equal(cleaned.refill.team, 0);
    assert.equal(cleaned.refill.box, "ones");
    assert.equal(cleaned.log.length, 3);
    assert.equal(K.store.isOverOf(cleaned), false);

    K.store.endGame();
    storage.setItem("knuffle.v4.game", JSON.stringify(saved));
    const loaded = K.store.load();
    assert.ok(loaded);
    assert.equal(K.store.currentTeam(), 0);
    assert.equal(K.store.refill().box, "ones");
    assert.equal(K.store.entriesFor(0).ones, undefined);
    assert.equal(K.store.entriesFor(1).ones.points, 2);
    assert.ok(K.store.score("threes", 6, false));
    assert.equal(K.store.currentTeam(), 1);
    assertStandardLog(K.store.game);

    assert.equal(K.store.sanitize({
      version: 4,
      teams: teams3(),
      log: [
        { team: 1, box: "ones", points: 2, scratched: false }
      ],
      startedAt: 1
    }), null);
  });

  test("clearing another box or undoing during refill stays predictable", () => {
    K.store.newGame(teams3());
    assert.ok(K.store.score("ones", 1, false));
    assert.ok(K.store.score("ones", 2, false));
    assert.ok(K.store.score("ones", 3, false));
    K.store.clear(0, "ones");
    assert.equal(K.store.clear(1, "ones"), null);
    assert.equal(K.store.refill().team, 0);
    assert.equal(K.store.entriesFor(1).ones.points, 2);

    assert.equal(K.store.undo(), null);
    assert.equal(K.store.refill(), null);
    assert.equal(K.store.entriesFor(0).ones.points, 1);
    assert.equal(K.store.currentTeam(), 0);
    assert.equal(K.store.game.log.length, 3);
    assertStandardLog(K.store.game);
  });

  test("clearing several boxes still finishes into standard history", () => {
    K.store.newGame(teams3());
    assert.ok(K.store.score("ones", 4, false));
    assert.ok(K.store.score("ones", 5, false));
    assert.ok(K.store.score("chance", 20, false));
    assert.ok(K.store.score("twos", 6, false));

    K.store.clear(0, "ones");
    assert.ok(K.store.score("knuffle", 50, false));
    assert.equal(K.store.currentTeam(), 1);

    K.store.clear(2, "chance");
    assert.equal(K.store.currentTeam(), 2);
    assert.ok(K.store.score("fullHouse", 25, false));
    assert.equal(K.store.currentTeam(), 1);

    fillRest(K);
    assert.equal(K.store.isOver(), true);
    assert.equal(K.store.game.log.length, 39);
    assertStandardLog(K.store.game);
    assert.equal(K.store.game.refill, undefined);
    assert.ok(K.store.game.finishedAt);
    assert.equal(K.history.list().length, 1);
    const saved = K.history.list()[0];
    assert.equal(saved.log.length, saved.teams.length * K.rules.ROUNDS);
    saved.log.forEach((entry, i) => {
      assert.equal(entry.team, i % saved.teams.length);
    });
    assert.equal(saved.refill, undefined);
    assert.equal(K.store.entriesFor(0).knuffle.points, 50);
    assert.equal(K.store.entriesFor(2).fullHouse.points, 25);

    const exported = JSON.parse(K.history.exportJson());
    assert.equal(exported.games[0].refill, undefined);
    assert.equal(exported.games[0].log.length, 39);

    K.store.undo();
    assert.equal(K.store.isOver(), false);
    assert.equal(K.history.list().length, 0);
  });
});
