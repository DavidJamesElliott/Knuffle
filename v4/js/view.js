/* Knuffle views: functions that turn game data into HTML. No state lives here. */
window.Knuffle = window.Knuffle || {};

(function (K) {
  "use strict";

  var R = K.rules;
  var S = K.store;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function possessive(name) {
    return /s$/i.test(name) ? name + "’" : name + "’s";
  }

  function formatDate(ts, withTime) {
    var d = new Date(ts);
    var date = d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    return withTime ? date + ", " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : date;
  }

  // ---------- icons (inline SVG, no icon font needed) ----------

  var PIPS = {
    1: [[12, 12]],
    2: [[8, 8], [16, 16]],
    3: [[8, 8], [12, 12], [16, 16]],
    4: [[8, 8], [16, 8], [8, 16], [16, 16]],
    5: [[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]],
    6: [[8, 7.5], [16, 7.5], [8, 12], [16, 12], [8, 16.5], [16, 16.5]]
  };

  function dice(face) {
    var pips = PIPS[face].map(function (p) {
      return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.5" fill="currentColor"/>';
    }).join("");
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/>' + pips + "</svg>";
  }

  var STROKE = 'class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  var ICONS = {
    board: "<svg " + STROKE + '><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M4 15h16M10 4v16M15 4v16"/></svg>',
    sheet: "<svg " + STROKE + '><path d="M8 7h11M8 12h11M8 17h11"/><circle cx="4.5" cy="7" r="0.9" fill="currentColor"/><circle cx="4.5" cy="12" r="0.9" fill="currentColor"/><circle cx="4.5" cy="17" r="0.9" fill="currentColor"/></svg>',
    restart: "<svg " + STROKE + '><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg>',
    undo: "<svg " + STROKE + ' stroke-width="1.8"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    back: "<svg " + STROKE + ' stroke-width="1.8"><path d="M15 18l-6-6 6-6"/></svg>',
    plus: "<svg " + STROKE + '><path d="M12 6v12M6 12h12"/></svg>',
    history: "<svg " + STROKE + '><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v4h4"/><path d="M12 8v4l3 2"/></svg>',
    chevron: "<svg " + STROKE + '><path d="M9 6l6 6-6 6"/></svg>',
    download: "<svg " + STROKE + '><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/></svg>',
    upload: "<svg " + STROKE + '><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19h14"/></svg>',
    trash: "<svg " + STROKE + '><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>',
    theme: "<svg " + STROKE + '><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/></svg>',
    sun: "<svg " + STROKE + '><circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></svg>',
    moon: "<svg " + STROKE + '><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5z"/></svg>',
    device: "<svg " + STROKE + '><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/></svg>'
  };

  function boxIcon(box) {
    return box.kind === "upper" ? dice(box.face) : '<span class="code">' + esc(box.short) + "</span>";
  }

  function topbar(opts) {
    var left = opts.back
      ? '<button type="button" class="icon-btn" data-action="' + opts.back + '" aria-label="Back">' + ICONS.back + "</button>"
      : '<span class="brand">Knuffle</span>';
    var right = "";
    if (opts.board !== undefined) {
      right += '<button type="button" class="icon-btn" data-action="toggle-board" aria-pressed="' + !!opts.board + '" aria-label="' + (opts.board ? "Show score sheet" : "Show all teams") + '">' + (opts.board ? ICONS.sheet : ICONS.board) + "</button>";
    }
    right += '<button type="button" class="icon-btn" data-action="open-theme" aria-label="Appearance">' + ICONS.theme + "</button>";
    if (opts.history) right += '<button type="button" class="icon-btn" data-action="open-history" aria-label="History and stats">' + ICONS.history + "</button>";
    if (opts.restart) right += '<button type="button" class="icon-btn" data-action="ask-new-game" aria-label="New game">' + ICONS.restart + "</button>";
    return '<div class="topbar">' + left + '<div class="topbar-actions">' + right + "</div></div>";
  }

  // ---------- setup ----------

  function setup(draft, recent, hasHistory) {
    var seg = "";
    for (var n = 1; n <= R.MAX_TEAMS; n++) {
      seg += '<button type="button" role="radio" aria-checked="' + (draft.count === n) + '" data-action="set-count" data-count="' + n + '">' + n + "</button>";
    }
    var names = "";
    for (var i = 0; i < draft.count; i++) {
      names +=
        '<label class="name-field" data-color="' + R.TEAM_COLORS[i] + '">' +
        '<span class="swatch" aria-hidden="true"></span>' +
        '<span class="sr-only">Team ' + (i + 1) + " name</span>" +
        '<input type="text" data-name-index="' + i + '" maxlength="' + R.MAX_NAME_LENGTH + '" autocomplete="off" autocapitalize="words" enterkeyhint="' + (i === draft.count - 1 ? "go" : "next") + '" placeholder="Team ' + (i + 1) + '" value="' + esc(draft.names[i] || "") + '">' +
        "</label>";
    }

    var used = draft.names.slice(0, draft.count).map(function (n) { return (n || "").trim().toLowerCase(); });
    var suggestions = recent.filter(function (n) { return used.indexOf(n.toLowerCase()) === -1; });
    var recentHtml = suggestions.length
      ? '<div class="recent"><span class="recent-label">Recent</span>' + suggestions.map(function (n) {
          return '<button type="button" class="pill" data-action="use-name" data-name="' + esc(n) + '">' + esc(n) + "</button>";
        }).join("") + "</div>"
      : "";

    return (
      '<main class="setup">' +
      '<div class="setup-top">' +
      (hasHistory ? "" : '<button type="button" class="import-link" data-action="import-history">Import a backup</button><input type="file" id="importFile" accept="application/json,.json" hidden>') +
      '<button type="button" class="icon-btn" data-action="open-theme" aria-label="Appearance">' + ICONS.theme + "</button>" +
      (hasHistory ? '<button type="button" class="pill pill-icon" data-action="open-history">' + ICONS.history + "History and stats</button>" : "") +
      "</div>" +
      '<div class="setup-head"><div class="logo">' + dice(5) + "</div><h1>Knuffle</h1><p>Set up a new game</p></div>" +
      '<section class="card"><h2 id="countLabel">How many teams?</h2><div class="segmented" role="radiogroup" aria-labelledby="countLabel">' + seg + "</div></section>" +
      '<section class="card"><h2>Team names</h2><div class="name-list">' + names + "</div>" + recentHtml + "</section>" +
      firstPicker(draft) +
      '<button type="button" class="btn btn-primary btn-block" data-action="start">Start game</button>' +
      "</main>"
    );
  }

  function firstPicker(draft) {
    if (draft.count < 2) return "";
    var opts = "";
    for (var i = 0; i < draft.count; i++) {
      var name = (draft.names[i] || "").trim() || "Team " + (i + 1);
      opts +=
        '<button type="button" class="first-opt" role="radio" data-color="' + R.TEAM_COLORS[i] + '" data-action="set-first" data-first="' + i + '" aria-checked="' + (draft.first === i) + '">' +
        '<i class="turn-dot" aria-hidden="true"></i><span>' + esc(name) + "</span></button>";
    }
    return (
      '<section class="card"><div class="card-head"><h2 id="firstLabel">Who goes first?</h2>' +
      '<button type="button" class="pill" data-action="random-first">' + dice(3) + "Roll for it</button></div>" +
      '<div class="first-list" role="radiogroup" aria-labelledby="firstLabel">' + opts + "</div>" +
      '<p class="sheet-sub first-note">Play then goes round in the order above.</p></section>'
    );
  }

  // ---------- turn screen ----------

  function chips(game, viewTeam, current, totals) {
    return '<div class="chips">' + game.teams.map(function (t, i) {
      var name = S.teamName(i);
      return (
        '<button type="button" class="chip" data-color="' + t.color + '" data-action="view-team" data-team="' + i + '" aria-pressed="' + (i === viewTeam) + '" aria-label="' + esc(name) + ", " + totals[i] + " points" + (i === current ? ", playing now" : "") + '">' +
        '<span class="chip-name">' + (i === current ? '<i class="turn-dot" aria-hidden="true"></i>' : "") + "<span>" + esc(name) + "</span></span>" +
        '<span class="chip-total">' + totals[i] + "</span></button>"
      );
    }).join("") + "</div>";
  }

  function bonusBar(sheet, entries) {
    var upperDone = R.BOXES.filter(function (b) { return b.kind === "upper" && entries[b.id]; }).length === 6;
    var pct = Math.min(100, Math.round((sheet.upper / R.BONUS_THRESHOLD) * 100));
    var right = sheet.bonus
      ? "+" + R.BONUS_POINTS + " earned"
      : upperDone ? "Missed" : sheet.upper + " / " + R.BONUS_THRESHOLD;
    return (
      '<div class="bonus"><div class="bonus-labels"><span>Above the line bonus</span><span>' + right + "</span></div>" +
      '<div class="bar" role="progressbar" aria-label="Above the line bonus progress" aria-valuemin="0" aria-valuemax="' + R.BONUS_THRESHOLD + '" aria-valuenow="' + Math.min(sheet.upper, R.BONUS_THRESHOLD) + '"><div style="width:' + pct + '%"></div></div></div>'
    );
  }

  function turnHero(ctx) {
    var game = S.game;
    var viewName = S.teamName(ctx.viewTeam);
    var peeking = ctx.viewTeam !== ctx.current;
    var title = peeking ? possessive(viewName) + " sheet" : possessive(viewName) + " turn";
    var html =
      topbar({ board: ctx.board, restart: true }) +
      chips(game, ctx.board ? -1 : ctx.viewTeam, ctx.current, ctx.totals) +
      '<div class="title-row"><h1>' + esc(title) + '</h1><span class="meta">Round ' + ctx.round + " of " + R.ROUNDS + "</span></div>";
    if (peeking && !ctx.board) {
      html += '<button type="button" class="back-pill" data-action="view-team" data-team="' + ctx.current + '">' + ICONS.back + "Back to " + esc(possessive(S.teamName(ctx.current))) + " turn</button>";
    }
    if (!ctx.board) html += bonusBar(ctx.sheet, ctx.entries);
    return html;
  }

  function row(box, entry, team, interactive, justScored) {
    var cls = "row " + (entry ? (entry.scratched ? "is-scratched" : "is-scored") : "is-open");
    if (justScored) cls += " just-scored";
    var value = entry ? (entry.scratched ? "0" : String(entry.points)) : "–";
    var state = entry ? (entry.scratched ? "scratched" : entry.points + " points") : "open";
    var inner =
      '<span class="row-icon">' + boxIcon(box) + "</span>" +
      '<span class="row-label">' + esc(box.label) + "</span>" +
      '<span class="row-value">' + value + "</span>";

    if (!interactive) {
      return '<div class="' + cls + ' is-locked" aria-label="' + esc(box.label) + ", " + state + '">' + inner + "</div>";
    }
    return (
      '<button type="button" class="' + cls + '" data-action="open-box" data-box="' + box.id + '" data-team="' + team + '" aria-label="' + esc(box.label) + ", " + state + (entry ? ", tap to change" : ", tap to score") + '">' + inner + "</button>"
    );
  }

  function scoreSheet(ctx) {
    var upper = "";
    var lower = "";
    var peeking = ctx.viewTeam !== ctx.current;
    R.BOXES.forEach(function (box) {
      var entry = ctx.entries[box.id];
      // Open boxes can only be scored on that team's own turn; filled boxes can always be corrected.
      var interactive = !!entry || !peeking;
      var html = row(box, entry, ctx.viewTeam, interactive, ctx.justScored === box.id);
      if (box.kind === "upper") upper += html;
      else lower += html;
    });
    var bonusRow =
      '<div class="row is-static' + (ctx.sheet.bonus ? " bonus-earned" : "") + '"><span class="row-icon">' + ICONS.plus + '</span><span class="row-label">Bonus - Above the line</span><span class="row-value">' +
      (ctx.sheet.bonus ? "+" + ctx.sheet.bonus : "–") + "</span></div>";
    var who = esc(possessive(S.teamName(ctx.viewTeam)));
    var hint = "";
    if (!peeking) {
      hint = ctx.refill
        ? '<p class="hint">Pick a replacement box. Tap a filled box to correct or clear it.</p>'
        : '<p class="hint">Tap a box to score it. Tap a filled box to correct or clear it.</p>';
    }

    return (
      '<section class="sheet" aria-label="' + who + ' above the line section">' + upper + '<div class="divider"></div>' + bonusRow + "</section>" +
      '<section class="sheet" aria-label="' + who + ' lower section">' + lower + "</section>" +
      '<div class="total-row"><span>Total</span><strong>' + ctx.sheet.total + "</strong></div>" +
      hint
    );
  }

  // ---------- board (every team side by side, for the current game or one from history) ----------

  /** History shows one spelling per team: the most recently used one. */
  function teamLabel(game, team, canonical) {
    var stored = game.teams[team].name;
    if (canonical && stored && K.history && K.history.displayName) return K.history.displayName(stored);
    return S.teamNameOf(game, team);
  }

  function board(game, current, canonical) {
    var teams = game.teams.map(function (_, t) { return t; });
    var entries = teams.map(function (t) { return S.entriesOf(game, t); });
    var sheets = S.scoresOf(game);
    var cls = function (t, extra) {
      var c = (t === current ? "is-current " : "") + (extra || "");
      return c ? ' class="' + c.trim() + '"' : "";
    };

    var head = '<tr><th><span class="sr-only">Box</span></th>' + teams.map(function (t) {
      return "<th" + cls(t) + ' data-color="' + game.teams[t].color + '"><span class="head">' + esc(teamLabel(game, t, canonical)) + "</span></th>";
    }).join("") + "</tr>";

    var body = "";
    R.BOXES.forEach(function (box, i) {
      body += "<tr><td>" + esc(box.kind === "upper" ? box.label : box.short + " · " + box.label) + "</td>" + teams.map(function (t) {
        var e = entries[t][box.id];
        if (!e) return "<td" + cls(t, "open") + ">–</td>";
        if (e.scratched) return "<td" + cls(t, "scratched") + ">0</td>";
        return "<td" + cls(t) + ">" + e.points + "</td>";
      }).join("") + "</tr>";
      if (i === 5) {
        body += '<tr class="sum"><td>Above the line</td>' + teams.map(function (t) { return "<td" + cls(t) + ">" + sheets[t].upper + "</td>"; }).join("") + "</tr>";
        body += "<tr><td>Above the line bonus</td>" + teams.map(function (t) { return "<td" + cls(t) + ">" + (sheets[t].bonus ? "+" + sheets[t].bonus : "–") + "</td>"; }).join("") + "</tr>";
      }
    });
    body += '<tr class="sum total"><td>Total</td>' + teams.map(function (t) { return "<td" + cls(t) + ">" + sheets[t].total + "</td>"; }).join("") + "</tr>";

    return '<div class="board-wrap"><table class="board"><caption class="sr-only">All teams’ scores</caption><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>";
  }

  // ---------- results ----------

  function winnerTitle(game, ranked, canonical) {
    var winners = ranked.filter(function (r) { return r.place === 1; });
    var names = winners.map(function (r) { return teamLabel(game, r.team, canonical); });
    var title = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0];
    var eyebrow = game.teams.length === 1 ? "Final score" : winners.length > 1 ? "It’s a tie" : "Winner";
    return { eyebrow: eyebrow, title: title, points: winners[0].total };
  }

  function resultsHero(ranked) {
    var w = winnerTitle(S.game, ranked);
    return (
      topbar({ history: true, restart: true }) +
      '<div><p class="eyebrow">' + w.eyebrow + "</p><h1>" + esc(w.title) + "</h1></div>" +
      '<p class="meta">' + w.points + " points</p>"
    );
  }

  function podium(game, ranked, badges, canonical) {
    var sheets = S.scoresOf(game);
    return '<ol class="podium" aria-label="Final standings">' + ranked.map(function (r) {
      var t = game.teams[r.team];
      var s = sheets[r.team];
      var detail = (s.bonus ? "Bonus earned" : "No bonus") + (r.tied ? " · tied" : "");
      var badge = badges && badges[r.team] ? '<em class="badge">' + esc(badges[r.team]) + "</em>" : "";
      return (
        '<li data-color="' + t.color + '"' + (r.place === 1 ? ' class="first"' : "") + ">" +
        '<span class="place" aria-label="Place ' + r.place + '">' + r.place + "</span>" +
        '<span class="who"><strong>' + esc(teamLabel(game, r.team, canonical)) + "</strong><span>" + detail + "</span>" + badge + "</span>" +
        '<span class="pts">' + r.total + "</span></li>"
      );
    }).join("") + "</ol>";
  }

  function results(ranked, badges) {
    return (
      podium(S.game, ranked, badges) +
      '<div class="actions">' +
      '<button type="button" class="btn btn-primary btn-block" data-action="play-again">Play again with these teams</button>' +
      '<button type="button" class="btn btn-secondary btn-block" data-action="new-teams">New teams</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-action="undo-last">' + ICONS.undo + "Undo last score</button>" +
      "</div>"
    );
  }

  // ---------- history ----------

  function historyHero(count, tab) {
    var tabs = [["teams", "Teams"], ["games", "Games"]].map(function (t) {
      return '<button type="button" role="tab" aria-selected="' + (tab === t[0]) + '" data-action="history-tab" data-tab="' + t[0] + '">' + t[1] + "</button>";
    }).join("");
    return (
      topbar({ back: "close-history" }) +
      '<div><h1>History and stats</h1><p class="meta">' + (count === 1 ? "1 game played" : count + " games played") + "</p></div>" +
      '<div class="segmented tabs" role="tablist" aria-label="History view">' + tabs + "</div>"
    );
  }

  function stat(label, value) {
    return '<div class="stat"><span>' + label + "</span><strong>" + value + "</strong></div>";
  }

  function teamsTab(stats, high) {
    if (!stats.length && !high) return emptyHistory();
    var html = "";
    if (high) {
      var champ = stats[0];
      html +=
        '<section class="records">' +
        '<div class="record" data-color="' + high.color + '"><span>High score</span><strong>' + high.total + "</strong><em>" + esc(high.name) + " · " + formatDate(high.at) + "</em></div>" +
        (champ && champ.wins
          ? '<div class="record" data-color="' + champ.color + '"><span>Most wins</span><strong>' + champ.wins + "</strong><em>" + esc(champ.name) + "</em></div>"
          : "") +
        "</section>";
    }
    if (!stats.length) {
      return html + '<p class="hint">Give teams a name when you set up a game to track their stats here.</p>';
    }
    html += stats.map(function (s) {
      return (
        '<article class="stat-card" data-color="' + s.color + '">' +
        '<header><span class="avatar" aria-hidden="true">' + esc(s.name.charAt(0).toUpperCase()) + "</span>" +
        "<div><strong>" + esc(s.name) + "</strong><span>" + s.games + (s.games === 1 ? " game" : " games") + " · last played " + formatDate(s.lastPlayed) + "</span></div></header>" +
        '<div class="stat-grid">' +
        stat("Wins", s.multiGames ? s.wins + " <small>" + s.winRate + "%</small>" : "–") +
        stat("Average", s.average) +
        stat("Best", s.best) +
        stat("Above the line bonus", s.bonusRate + "%") +
        stat("Knuffles", s.knuffles) +
        "</div></article>"
      );
    }).join("");
    return html;
  }

  function gamesTab(games) {
    if (!games.length) return emptyHistory();
    return '<div class="game-list">' + games.map(function (g) {
      var ranked = S.standingsOf(g);
      var teams = ranked.map(function (r) {
        return '<span class="mini" data-color="' + g.teams[r.team].color + '"' + (r.place === 1 && g.teams.length > 1 ? ' data-win="1"' : "") + ">" + esc(teamLabel(g, r.team, true)) + " <b>" + r.total + "</b></span>";
      }).join("");
      var w = winnerTitle(g, ranked, true);
      return (
        '<button type="button" class="game-row" data-action="open-game" data-game="' + esc(g.id) + '" aria-label="' + esc(formatDate(g.finishedAt || g.startedAt, true)) + ", " + esc(w.eyebrow + ": " + w.title) + '">' +
        '<span class="game-date">' + esc(formatDate(g.finishedAt || g.startedAt, true)) + "</span>" +
        '<span class="game-teams">' + teams + "</span>" +
        '<span class="game-go">' + ICONS.chevron + "</span></button>"
      );
    }).join("") + "</div>";
  }

  function emptyHistory() {
    return (
      '<div class="empty"><div class="logo">' + dice(3) + "</div><h2>Your first game starts the story</h2>" +
      "<p>Finished games show up here, with wins, averages and best scores for every named team.</p></div>"
    );
  }

  function backupCard(hasGames) {
    return (
      '<section class="card backup"><h2>Backup</h2>' +
      '<p class="sheet-sub">History is saved on this device only. Export a backup to keep it safe or move it to another device.</p>' +
      '<div class="backup-actions">' +
      (hasGames ? '<button type="button" class="btn btn-secondary" data-action="export-history">' + ICONS.download + "Export</button>" : "") +
      '<button type="button" class="btn btn-secondary" data-action="import-history">' + ICONS.upload + "Import</button>" +
      "</div>" +
      (hasGames ? '<button type="button" class="btn btn-ghost btn-block danger-text" data-action="ask-clear-history">' + ICONS.trash + "Delete all history</button>" : "") +
      '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      "</section>"
    );
  }

  function historyMain(tab, games, stats, high) {
    return (tab === "games" ? gamesTab(games) : teamsTab(stats, high)) + backupCard(games.length > 0);
  }

  function gameHero(game) {
    var ranked = S.standingsOf(game);
    var w = winnerTitle(game, ranked, true);
    return (
      topbar({ back: "close-game" }) +
      '<div><p class="eyebrow">' + esc(formatDate(game.finishedAt || game.startedAt, true)) + "</p><h1>" + esc(w.title) + "</h1></div>" +
      '<p class="meta">' + w.eyebrow + " · " + w.points + " points</p>"
    );
  }

  function gameDetail(game) {
    return (
      podium(game, S.standingsOf(game), null, true) +
      board(game, -1, true) +
      '<div class="actions"><button type="button" class="btn btn-ghost btn-block danger-text" data-action="ask-delete-game" data-game="' + esc(game.id) + '">' + ICONS.trash + "Delete this game</button></div>"
    );
  }

  // ---------- bottom sheets ----------

  function pickSheet(team, box, entry) {
    var t = S.game.teams[team];
    var name = S.teamName(team);
    var title, sub, optsCls;
    if (box.kind === "upper") {
      title = "How many " + box.plural + "?";
      sub = "Count the dice showing " + box.face + ".";
      optsCls = "upper";
    } else if (box.kind === "sum") {
      title = box.label;
      sub = "Add up all five dice.";
      optsCls = "sum";
    } else {
      title = box.label;
      sub = "Worth " + box.points + " points.";
      optsCls = "fixed";
    }
    if (entry) sub = "Change the score for " + box.label.toLowerCase() + ".";

    var options = R.optionsFor(box).map(function (pts) {
      var on = !!entry && !entry.scratched && entry.points === pts;
      var label;
      if (box.kind === "upper") label = pts / box.face + "<small>" + pts + " pts</small>";
      else if (box.kind === "sum") label = String(pts);
      else label = "Score " + pts;
      var aria = box.kind === "upper" ? (pts / box.face) + " " + box.plural + ", " + pts + " points" : pts + " points";
      return '<button type="button" class="opt" data-action="pick" data-points="' + pts + '" aria-pressed="' + on + '" aria-label="' + aria + '">' + label + "</button>";
    }).join("");

    var scratchOn = !!entry && entry.scratched;
    var actions = entry
      ? '<div class="sheet-actions with-clear">' +
        '<button type="button" class="btn btn-secondary" data-action="clear-box">Clear</button>' +
        '<button type="button" class="btn btn-danger" data-action="pick" data-scratch="1" aria-pressed="' + scratchOn + '">' + (scratchOn ? "Scratched" : "Scratch") + "</button>" +
        '<button type="button" class="btn btn-secondary" data-action="close-sheet">Cancel</button>' +
        "</div>"
      : '<div class="sheet-actions">' +
        '<button type="button" class="btn btn-danger" data-action="pick" data-scratch="1" aria-pressed="' + scratchOn + '">Scratch</button>' +
        '<button type="button" class="btn btn-secondary" data-action="close-sheet">Cancel</button>' +
        "</div>";
    return (
      '<div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" data-color="' + t.color + '">' +
      '<div class="grip" aria-hidden="true"></div>' +
      '<span class="sheet-team"><i class="turn-dot" aria-hidden="true"></i>' + esc(name) + "</span>" +
      '<h2 id="sheetTitle">' + esc(title) + "</h2>" +
      '<p class="sheet-sub">' + esc(sub) + "</p>" +
      '<div class="options ' + optsCls + '">' + options + "</div>" +
      actions +
      "</div>"
    );
  }

  function confirmSheet(title, text, confirmLabel, cancelLabel) {
    return (
      '<div class="sheet-panel" role="alertdialog" aria-modal="true" aria-labelledby="sheetTitle" aria-describedby="sheetText">' +
      '<div class="grip" aria-hidden="true"></div>' +
      '<h2 id="sheetTitle">' + esc(title) + "</h2>" +
      '<p class="sheet-text" id="sheetText">' + esc(text) + "</p>" +
      '<div class="sheet-actions">' +
      '<button type="button" class="btn btn-danger" data-action="confirm">' + esc(confirmLabel) + "</button>" +
      '<button type="button" class="btn btn-secondary" data-action="close-sheet">' + esc(cancelLabel || "Cancel") + "</button>" +
      "</div></div>"
    );
  }

  function themeSheet(pref) {
    var choices = [
      ["auto", ICONS.device, "Automatic", "Match this device’s setting"],
      ["light", ICONS.sun, "Light", "Always light"],
      ["dark", ICONS.moon, "Dark", "Always dark, easier in a dim room"]
    ];
    var opts = choices.map(function (c) {
      return (
        '<button type="button" class="theme-opt" role="radio" aria-checked="' + (pref === c[0]) + '" data-action="set-theme" data-theme-value="' + c[0] + '">' +
        c[1] + "<span><strong>" + c[2] + "</strong><small>" + c[3] + '</small></span><span class="check" aria-hidden="true"></span></button>'
      );
    }).join("");
    return (
      '<div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">' +
      '<div class="grip" aria-hidden="true"></div>' +
      '<h2 id="sheetTitle">Appearance</h2>' +
      '<p class="sheet-sub">Choose how Knuffle looks on this device.</p>' +
      '<div class="theme-options" role="radiogroup" aria-labelledby="sheetTitle">' + opts + "</div>" +
      '<div class="sheet-actions single"><button type="button" class="btn btn-secondary" data-action="close-sheet">Done</button></div>' +
      "</div>"
    );
  }

  function toast(text) {
    return "<span>" + esc(text) + '</span><button type="button" data-action="undo">' + ICONS.undo + "Undo</button>";
  }

  K.view = {
    esc: esc,
    possessive: possessive,
    setup: setup,
    turnHero: turnHero,
    scoreSheet: scoreSheet,
    board: board,
    resultsHero: resultsHero,
    results: results,
    historyHero: historyHero,
    historyMain: historyMain,
    gameHero: gameHero,
    gameDetail: gameDetail,
    pickSheet: pickSheet,
    confirmSheet: confirmSheet,
    themeSheet: themeSheet,
    toast: toast
  };
})(window.Knuffle);
