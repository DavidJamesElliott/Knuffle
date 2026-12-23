/*
 * Game state. A game is its teams plus an ordered log of scores; everything
 * else (whose turn, round, totals, game over) is worked out from the log.
 * Because every turn fills exactly one box, turn order is log.length % teams.
 * Clearing an earlier box leaves a refill hole: that team picks a replacement,
 * then the log is sequential again and play returns to the interrupted turn.
 */
window.Knuffle = window.Knuffle || {};

(function (K) {
  "use strict";

  var R = K.rules;
  var STORAGE_KEY = "knuffle.v4.game";
  var game = null;
  var lastReplacement = null; // in-memory: toast Undo after a refill, not saved

  function newId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  // ---------- helpers that work on any game (current or from history) ----------

  function entriesOf(g, team) {
    var out = {};
    g.log.forEach(function (e) {
      if (e.team === team) out[e.box] = e;
    });
    return out;
  }

  function teamNameOf(g, team) {
    return g.teams[team].name || "Team " + (team + 1);
  }

  function scoresOf(g) {
    return g.teams.map(function (_, t) { return R.scoreSheet(entriesOf(g, t)); });
  }

  function isOverOf(g) {
    return !g.refill && g.log.length >= g.teams.length * R.ROUNDS;
  }

  function sequentialLog(log, teamCount) {
    var seen = {};
    var i, e, box, key;
    for (i = 0; i < log.length; i++) {
      e = log[i];
      if (!e) return false;
      box = R.BOX_BY_ID[e.box];
      key = (i % teamCount) + ":" + e.box;
      if (e.team !== i % teamCount || !box || seen[key]) return false;
      if (!R.isValidEntry(box, e.points, !!e.scratched)) return false;
      seen[key] = true;
    }
    return log.length <= teamCount * R.ROUNDS;
  }

  function copyEntry(e) {
    return { team: e.team, box: e.box, points: e.points, scratched: !!e.scratched };
  }

  /** Validate a mid-refill hole. Returns the cleaned refill, or false if it is not usable. */
  function readRefill(raw, teams, log) {
    var r, team, index, box, trial, i, e, key, seen;
    if (!raw) return null;
    r = raw;
    team = r.team;
    index = r.index;
    if (typeof team !== "number" || team !== Math.floor(team) || team < 0 || team >= teams.length) return false;
    if (typeof index !== "number" || index !== Math.floor(index) || index < 0 || index >= log.length) return false;
    if (index % teams.length !== team) return false;
    box = R.BOX_BY_ID[r.box];
    if (!box || !R.isValidEntry(box, r.points, !!r.scratched)) return false;

    seen = {};
    for (i = 0; i < log.length; i++) {
      e = log[i];
      if (!e) return false;
      box = R.BOX_BY_ID[e.box];
      key = e.team + ":" + e.box;
      if (typeof e.team !== "number" || e.team < 0 || e.team >= teams.length || !box || seen[key]) return false;
      if (!R.isValidEntry(box, e.points, !!e.scratched)) return false;
      seen[key] = true;
    }
    if (seen[team + ":" + r.box]) return false;

    trial = log.map(copyEntry);
    trial.splice(index, 0, { team: team, box: r.box, points: r.points, scratched: !!r.scratched });
    if (!sequentialLog(trial, teams.length)) return false;
    return {
      team: team,
      index: index,
      box: r.box,
      points: r.points,
      scratched: !!r.scratched
    };
  }

  /** Teams ranked by total; ties share a place and keep team order. */
  function standingsOf(g) {
    var s = scoresOf(g);
    var ranked = g.teams.map(function (_, t) {
      return { team: t, total: s[t].total, bonus: s[t].bonus };
    }).sort(function (a, b) { return b.total - a.total || a.team - b.team; });
    ranked.forEach(function (r) {
      r.place = ranked.filter(function (o) { return o.total > r.total; }).length + 1;
      r.tied = ranked.filter(function (o) { return o.total === r.total; }).length > 1;
    });
    return ranked;
  }

  /** Check and clean a game read from storage or a backup file. Returns null if it isn't valid. */
  function sanitize(raw) {
    if (!raw || raw.version !== 4 || !Array.isArray(raw.teams) || !Array.isArray(raw.log)) return null;
    if (raw.teams.length < 1 || raw.teams.length > R.MAX_TEAMS) return null;

    var teams = raw.teams.map(function (t, i) {
      t = t || {};
      return {
        name: typeof t.name === "string" ? t.name.trim().slice(0, R.MAX_NAME_LENGTH) : "",
        color: R.TEAM_COLORS.indexOf(t.color) !== -1 ? t.color : R.TEAM_COLORS[i]
      };
    });

    var log = [];
    var refill = null;
    var i, e;
    for (i = 0; i < raw.log.length; i++) {
      e = raw.log[i];
      if (!e) return null;
      log.push({ team: e.team, box: e.box, points: e.points, scratched: !!e.scratched });
    }

    if (raw.refill) {
      refill = readRefill(raw.refill, teams, log);
      if (!refill) return null;
    } else if (!sequentialLog(log, teams.length)) {
      return null;
    }
    if (log.length > teams.length * R.ROUNDS) return null;

    var out = {
      version: 4,
      id: typeof raw.id === "string" && /^[a-z0-9-]{1,40}$/.test(raw.id) ? raw.id : newId(),
      teams: teams,
      log: log,
      startedAt: Number(raw.startedAt) || Date.now()
    };
    if (refill) out.refill = refill;
    if (!refill && Number(raw.finishedAt)) out.finishedAt = Number(raw.finishedAt);
    return out;
  }

  // ---------- persistence (this device only) ----------

  function save() {
    try {
      if (game) localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
      else localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* private mode or storage blocked: the game still works, it just won't survive a refresh */ }
  }

  function load() {
    lastReplacement = null;
    try {
      game = sanitize(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch (e) {
      game = null;
    }
    return game;
  }

  /** Finished games go into history; undoing the last score takes them out again. */
  function syncHistory() {
    if (!K.history || !game) return;
    if (isOverOf(game)) {
      if (!game.finishedAt) game.finishedAt = Date.now();
      K.history.upsert(game);
    } else {
      delete game.finishedAt;
      K.history.remove(game.id);
    }
  }

  // ---------- current game ----------

  function entriesFor(team) { return entriesOf(game, team); }
  function teamName(team) { return teamNameOf(game, team); }
  function currentTeam() {
    if (game.refill) return game.refill.team;
    return game.log.length % game.teams.length;
  }
  function round() {
    return Math.min(R.ROUNDS, Math.floor(game.log.length / game.teams.length) + 1);
  }
  function refill() { return game && game.refill ? game.refill : null; }
  function canUndoReplacement() { return !!lastReplacement; }
  function isOver() { return isOverOf(game); }
  function scores() { return scoresOf(game); }
  function standings() { return standingsOf(game); }

  function newGame(teams) {
    lastReplacement = null;
    game = {
      version: 4,
      id: newId(),
      teams: teams.slice(0, R.MAX_TEAMS).map(function (t, i) {
        return {
          name: String(t.name || "").trim().slice(0, R.MAX_NAME_LENGTH),
          color: R.TEAM_COLORS.indexOf(t.color) !== -1 ? t.color : R.TEAM_COLORS[i]
        };
      }),
      log: [],
      startedAt: Date.now()
    };
    save();
    return game;
  }

  /** Score a box for the team whose turn it is. Returns the new entry, or null if not allowed. */
  function score(boxId, points, scratched) {
    if (!game || isOver()) return null;
    var team = currentTeam();
    var box = R.BOX_BY_ID[boxId];
    if (entriesFor(team)[boxId]) return null;
    if (!R.isValidEntry(box, points, scratched)) return null;
    var entry = { team: team, box: boxId, points: points, scratched: !!scratched };
    if (game.refill) {
      game.log.splice(game.refill.index, 0, entry);
      lastReplacement = { index: game.refill.index, cleared: copyEntry(game.refill) };
      delete game.refill;
    } else {
      lastReplacement = null;
      game.log.push(entry);
    }
    syncHistory();
    save();
    return entry;
  }

  /** Correct an earlier score without changing whose turn it is. */
  function amend(team, boxId, points, scratched) {
    var box = R.BOX_BY_ID[boxId];
    if (!R.isValidEntry(box, points, scratched)) return false;
    for (var i = 0; i < game.log.length; i++) {
      var e = game.log[i];
      if (e.team === team && e.box === boxId) {
        e.points = points;
        e.scratched = !!scratched;
        syncHistory();
        save();
        return true;
      }
    }
    return false;
  }

  function findEntryIndex(team, boxId) {
    var i;
    for (i = 0; i < game.log.length; i++) {
      if (game.log[i].team === team && game.log[i].box === boxId) return i;
    }
    return -1;
  }

  /**
   * Remove a filled box. Last log entry is a normal undo. An earlier box opens a
   * refill so that team can pick a replacement without moving anyone else's scores.
   * Returns { kind: "last"|"earlier", entry } or null.
   */
  function clear(team, boxId) {
    var idx, removed;
    if (!game) return null;
    if (game.refill) return null;
    idx = findEntryIndex(team, boxId);
    if (idx < 0) return null;
    lastReplacement = null;
    if (idx === game.log.length - 1) {
      removed = undo();
      return removed ? { kind: "last", entry: removed } : null;
    }
    removed = game.log.splice(idx, 1)[0];
    game.refill = {
      team: team,
      index: idx,
      box: removed.box,
      points: removed.points,
      scratched: !!removed.scratched
    };
    syncHistory();
    save();
    return { kind: "earlier", entry: copyEntry(removed) };
  }

  function undo() {
    if (!game) return null;
    lastReplacement = null;
    if (game.refill) {
      game.log.splice(game.refill.index, 0, {
        team: game.refill.team,
        box: game.refill.box,
        points: game.refill.points,
        scratched: !!game.refill.scratched
      });
      delete game.refill;
      syncHistory();
      save();
      return null;
    }
    if (!game.log.length) return null;
    var removed = game.log.pop();
    syncHistory();
    save();
    return removed;
  }

  /** Put back the replacement just captured, and reopen the refill hole. */
  function undoReplacement() {
    var removed, cleared;
    if (!game || !lastReplacement) return null;
    cleared = lastReplacement.cleared;
    removed = game.log.splice(lastReplacement.index, 1)[0];
    game.refill = {
      team: cleared.team,
      index: lastReplacement.index,
      box: cleared.box,
      points: cleared.points,
      scratched: !!cleared.scratched
    };
    lastReplacement = null;
    syncHistory();
    save();
    return removed;
  }

  function endGame() {
    lastReplacement = null;
    game = null;
    save();
  }

  K.store = {
    load: load,
    get game() { return game; },
    sanitize: sanitize,
    entriesOf: entriesOf,
    teamNameOf: teamNameOf,
    scoresOf: scoresOf,
    standingsOf: standingsOf,
    isOverOf: isOverOf,
    entriesFor: entriesFor,
    teamName: teamName,
    currentTeam: currentTeam,
    round: round,
    isOver: isOver,
    refill: refill,
    canUndoReplacement: canUndoReplacement,
    scores: scores,
    standings: standings,
    newGame: newGame,
    score: score,
    amend: amend,
    clear: clear,
    undo: undo,
    undoReplacement: undoReplacement,
    endGame: endGame
  };
})(window.Knuffle);
