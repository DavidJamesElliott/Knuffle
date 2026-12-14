/*
 * Finished games and the stats worked out from them. Stored on this device only;
 * nothing is sent anywhere. Players can export a backup, import one, or delete it all.
 */
window.Knuffle = window.Knuffle || {};

(function (K) {
  "use strict";

  var S = K.store;
  var STORAGE_KEY = "knuffle.v4.history";
  var MAX_GAMES = 500; // roughly 1.5 MB at most, well inside browser storage limits
  var games = null;

  function read() {
    if (games) return games;
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
      games = Array.isArray(raw)
        ? raw.map(S.sanitize).filter(function (g) { return g && S.isOverOf(g); })
        : [];
    } catch (e) {
      games = [];
    }
    return games;
  }

  function write() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(games)); } catch (e) { /* storage full or blocked */ }
  }

  function when(g) { return g.finishedAt || g.startedAt; }

  function trim() {
    if (games.length <= MAX_GAMES) return;
    games.sort(function (a, b) { return when(b) - when(a); });
    games.length = MAX_GAMES;
  }

  /** Newest first. */
  function list() {
    return read().slice().sort(function (a, b) { return when(b) - when(a); });
  }

  function get(id) {
    return read().filter(function (g) { return g.id === id; })[0] || null;
  }

  function upsert(game) {
    read();
    var copy = JSON.parse(JSON.stringify(game));
    var i = games.findIndex(function (g) { return g.id === copy.id; });
    if (i === -1) games.push(copy);
    else games[i] = copy;
    trim();
    write();
  }

  function remove(id) {
    read();
    var before = games.length;
    games = games.filter(function (g) { return g.id !== id; });
    if (games.length !== before) write();
  }

  function clear() {
    games = [];
    write();
  }

  // ---------- stats ----------

  function key(name) { return name.trim().toLowerCase(); }

  /** One entry per named team, combining games played under the same name (ignoring case). */
  function teamStats(excludeId) {
    var by = {};
    list().forEach(function (g) {
      if (g.id === excludeId) return;
      var ranked = S.standingsOf(g);
      var multi = g.teams.length > 1;
      ranked.forEach(function (r) {
        var name = g.teams[r.team].name;
        if (!name) return; // "Team 1" etc. aren't the same people from game to game
        var k = key(name);
        var s = by[k];
        if (!s) {
          // list() is newest first, so the first sighting has the latest spelling and colour.
          s = by[k] = { name: name, color: g.teams[r.team].color, games: 0, multiGames: 0, wins: 0, points: 0, best: 0, knuffles: 0, bonuses: 0, lastPlayed: when(g) };
        }
        var kn = S.entriesOf(g, r.team).knuffle;
        s.games++;
        s.points += r.total;
        s.best = Math.max(s.best, r.total);
        if (r.bonus) s.bonuses++;
        if (kn && !kn.scratched) s.knuffles++;
        if (multi) {
          s.multiGames++;
          if (r.place === 1) s.wins++;
        }
      });
    });
    return Object.keys(by).map(function (k) {
      var s = by[k];
      s.average = Math.round(s.points / s.games);
      s.winRate = s.multiGames ? Math.round((s.wins / s.multiGames) * 100) : null;
      s.bonusRate = Math.round((s.bonuses / s.games) * 100);
      return s;
    }).sort(function (a, b) {
      return b.wins - a.wins || b.average - a.average || b.games - a.games || a.name.localeCompare(b.name);
    });
  }

  /**
   * One spelling for a name, the one used most recently.
   * "Owls" and "owls" are the same team; screens should not show both.
   */
  function displayName(name) {
    if (!name) return name;
    var k = key(name);
    var games = list();
    var g, t, i, j;
    for (i = 0; i < games.length; i++) {
      g = games[i];
      for (j = 0; j < g.teams.length; j++) {
        t = g.teams[j];
        if (t.name && key(t.name) === k) return t.name;
      }
    }
    return name;
  }

  /** Best single-game score across all games (named or not). */
  function highScore(excludeId) {
    var best = null;
    list().forEach(function (g) {
      if (g.id === excludeId) return;
      S.standingsOf(g).forEach(function (r) {
        if (!best || r.total > best.total) {
          var stored = g.teams[r.team].name;
          best = {
            total: r.total,
            name: stored ? displayName(stored) : S.teamNameOf(g, r.team),
            color: g.teams[r.team].color,
            at: when(g)
          };
        }
      });
    });
    return best;
  }

  /** Highest earlier score for a team name, or null if it has never played. */
  function bestBefore(name, excludeId) {
    if (!name) return null;
    var k = key(name);
    var best = null;
    list().forEach(function (g) {
      if (g.id === excludeId) return;
      var s = S.scoresOf(g);
      g.teams.forEach(function (t, i) {
        if (t.name && key(t.name) === k) best = Math.max(best === null ? -1 : best, s[i].total);
      });
    });
    return best;
  }

  /** Recently used team names, newest first, without repeats. */
  function recentNames(limit) {
    var seen = {};
    var out = [];
    list().forEach(function (g) {
      g.teams.forEach(function (t) {
        if (t.name && !seen[key(t.name)] && out.length < limit) {
          seen[key(t.name)] = true;
          out.push(t.name);
        }
      });
    });
    return out;
  }

  // ---------- backup ----------

  function exportJson() {
    return JSON.stringify({ app: "knuffle", version: 4, exportedAt: new Date().toISOString(), games: list() }, null, 2);
  }

  /** Adds finished games from a backup; games already here are skipped. Throws on an unreadable file. */
  function importJson(text) {
    var data = JSON.parse(text);
    var incoming = Array.isArray(data) ? data : data && data.games;
    if (!Array.isArray(incoming)) throw new Error("Not a Knuffle backup");
    read();
    var added = 0;
    var skipped = 0;
    incoming.forEach(function (raw) {
      var g = S.sanitize(raw);
      if (!g || !S.isOverOf(g) || get(g.id)) { skipped++; return; }
      games.push(g);
      added++;
    });
    trim();
    write();
    return { added: added, skipped: skipped };
  }

  K.history = {
    list: list,
    get: get,
    upsert: upsert,
    remove: remove,
    clear: clear,
    teamStats: teamStats,
    highScore: highScore,
    displayName: displayName,
    bestBefore: bestBefore,
    recentNames: recentNames,
    exportJson: exportJson,
    importJson: importJson
  };
})(window.Knuffle);
