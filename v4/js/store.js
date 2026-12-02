/*
 * Game state. A game is its teams plus an ordered log of scores; everything
 * else (whose turn, round, totals, game over) is worked out from the log.
 * Because every turn fills exactly one box, turn order is log.length % teams.
 */
window.Knuffle = window.Knuffle || {};

(function (K) {
  "use strict";

  var R = K.rules;
  var STORAGE_KEY = "knuffle.v4.game";
  var game = null;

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
    return g.log.length >= g.teams.length * R.ROUNDS;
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

    var seen = {};
    var log = [];
    for (var i = 0; i < raw.log.length; i++) {
      var e = raw.log[i];
      if (!e) return null;
      var expectedTeam = i % teams.length;
      var box = R.BOX_BY_ID[e.box];
      var key = expectedTeam + ":" + e.box;
      if (e.team !== expectedTeam || !box || seen[key]) return null;
      if (!R.isValidEntry(box, e.points, !!e.scratched)) return null;
      seen[key] = true;
      log.push({ team: e.team, box: e.box, points: e.points, scratched: !!e.scratched });
    }
    if (log.length > teams.length * R.ROUNDS) return null;

    var out = {
      version: 4,
      id: typeof raw.id === "string" && /^[a-z0-9-]{1,40}$/.test(raw.id) ? raw.id : newId(),
      teams: teams,
      log: log,
      startedAt: Number(raw.startedAt) || Date.now()
    };
    if (Number(raw.finishedAt)) out.finishedAt = Number(raw.finishedAt);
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
  function currentTeam() { return game.log.length % game.teams.length; }
  function round() { return Math.min(R.ROUNDS, Math.floor(game.log.length / game.teams.length) + 1); }
  function isOver() { return isOverOf(game); }
  function scores() { return scoresOf(game); }
  function standings() { return standingsOf(game); }

  function newGame(teams) {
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
    game.log.push(entry);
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

  function undo() {
    if (!game || !game.log.length) return null;
    var removed = game.log.pop();
    syncHistory();
    save();
    return removed;
  }

  function endGame() {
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
    scores: scores,
    standings: standings,
    newGame: newGame,
    score: score,
    amend: amend,
    undo: undo,
    endGame: endGame
  };
})(window.Knuffle);
