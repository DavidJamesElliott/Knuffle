/* Knuffle app: screen state, events, and the flow from one turn to the next. */
(function (K) {
  "use strict";

  var R = K.rules;
  var S = K.store;
  var V = K.view;
  var H = K.history;

  var HOLD_MS = 1300;      // how long the scorer's sheet stays up after scoring
  var TOAST_UNDO_MS = 5000;
  var TOAST_MS = 2600;

  var root = document.getElementById("app");
  var sheetRoot = document.getElementById("sheetRoot");
  var toastEl = document.getElementById("toast");
  var confettiEl = document.getElementById("confetti");

  var ui = {
    draft: { count: 2, names: [], first: 0 },
    viewTeam: null,   // null = follow whoever's turn it is
    board: false,     // show every team side by side
    holdTeam: null,   // team kept on screen briefly after it scores
    justScored: null, // { team, box } to flash
    sheet: null,      // open bottom sheet
    history: null     // { tab: "teams" | "games", gameId } while the History screen is open
  };
  var timers = { hold: null, toast: null };
  var lastFocus = null;

  // ---------- rendering ----------

  function focusKey(el) {
    if (!el || !el.getAttribute || !root.contains(el)) return null;
    var action = el.getAttribute("data-action");
    if (!action) return null;
    var sel = '[data-action="' + action + '"]';
    ["data-team", "data-box", "data-count"].forEach(function (a) {
      if (el.hasAttribute(a)) sel += "[" + a + '="' + el.getAttribute(a) + '"]';
    });
    return sel;
  }

  function ensureScreen(name, skeleton) {
    if (root.getAttribute("data-screen") !== name) {
      root.setAttribute("data-screen", name);
      root.innerHTML = skeleton;
      return true;
    }
    return false;
  }

  function render() {
    var key = focusKey(document.activeElement);
    var game = S.game;

    if (ui.history) {
      ensureScreen("game", '<header class="hero" id="hero"></header><main class="main" id="main"></main>');
      renderHistory();
    } else if (!game) {
      ensureScreen("setup", "");
      root.innerHTML = V.setup(ui.draft, H.recentNames(8), H.list().length > 0);
    } else {
      ensureScreen("game", '<header class="hero" id="hero"></header><main class="main" id="main"></main>');
      var showResults = S.isOver() && ui.holdTeam === null && ui.viewTeam === null && !ui.board;
      if (showResults) renderResults();
      else renderTurn();
    }

    if (key) {
      var again = root.querySelector(key);
      if (again) again.focus({ preventScroll: true });
    }
    if (window.KnufflePwa) window.KnufflePwa.onRender();
  }

  function renderTurn() {
    var game = S.game;
    var n = game.teams.length;
    var holding = ui.holdTeam !== null;
    var current = holding ? ui.holdTeam : S.currentTeam();
    var viewTeam = ui.viewTeam !== null ? ui.viewTeam : current;
    var entries = S.entriesFor(viewTeam);
    var ctx = {
      current: current,
      viewTeam: viewTeam,
      board: ui.board,
      entries: entries,
      sheet: R.scoreSheet(entries),
      totals: S.scores().map(function (s) { return s.total; }),
      round: holding ? Math.min(R.ROUNDS, Math.floor((game.log.length - 1) / n) + 1) : S.round(),
      justScored: ui.justScored && ui.justScored.team === viewTeam ? ui.justScored.box : null,
      refill: !!S.refill()
    };
    var hero = document.getElementById("hero");
    var main = document.getElementById("main");
    var color = game.teams[ui.board ? current : viewTeam].color;
    hero.setAttribute("data-color", color);
    main.setAttribute("data-color", color);
    hero.innerHTML = V.turnHero(ctx);
    main.innerHTML = ui.board ? V.board(game, current) : V.scoreSheet(ctx);
  }

  /** "New high score" beats everything in history; otherwise "New personal best" per named team. */
  function resultBadges(game, ranked) {
    var badges = {};
    var high = H.highScore(game.id);
    ranked.forEach(function (r) {
      var name = game.teams[r.team].name;
      if (high && r.place === 1 && r.total > high.total) {
        badges[r.team] = "New high score";
        return;
      }
      var prev = H.bestBefore(name, game.id);
      if (prev !== null && r.total > prev) badges[r.team] = "New personal best";
    });
    return badges;
  }

  function renderResults() {
    var ranked = S.standings();
    var hero = document.getElementById("hero");
    var main = document.getElementById("main");
    var color = S.game.teams[ranked[0].team].color;
    hero.setAttribute("data-color", color);
    main.setAttribute("data-color", color);
    hero.innerHTML = V.resultsHero(ranked);
    main.innerHTML = V.results(ranked, resultBadges(S.game, ranked));
  }

  function renderHistory() {
    var hero = document.getElementById("hero");
    var main = document.getElementById("main");
    var detail = ui.history.gameId ? H.get(ui.history.gameId) : null;
    if (ui.history.gameId && !detail) ui.history.gameId = null;

    if (detail) {
      var ranked = S.standingsOf(detail);
      var color = detail.teams[ranked[0].team].color;
      hero.setAttribute("data-color", color);
      main.setAttribute("data-color", color);
      hero.innerHTML = V.gameHero(detail);
      main.innerHTML = V.gameDetail(detail);
      return;
    }
    hero.removeAttribute("data-color");
    main.removeAttribute("data-color");
    var games = H.list();
    hero.innerHTML = V.historyHero(games.length, ui.history.tab);
    main.innerHTML = V.historyMain(ui.history.tab, games, H.teamStats(), H.highScore());
  }

  // ---------- bottom sheets ----------

  function openSheet(sheet, html) {
    ui.sheet = sheet;
    lastFocus = document.activeElement;
    sheetRoot.innerHTML = '<div class="sheet-backdrop" data-action="close-sheet"></div>' + html;
    document.body.style.overflow = "hidden";
    // Two frames so the slide-up transition runs from the closed position.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { sheetRoot.classList.add("sheet-open"); });
    });
    var first = sheetRoot.querySelector('.opt[aria-pressed="true"]') || sheetRoot.querySelector(".sheet-panel button");
    if (first) first.focus({ preventScroll: true });
  }

  function closeSheet() {
    if (!ui.sheet) return;
    ui.sheet = null;
    sheetRoot.classList.remove("sheet-open");
    document.body.style.overflow = "";
    setTimeout(function () { if (!ui.sheet) sheetRoot.innerHTML = ""; }, 340);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }

  function trapFocus(e) {
    var panel = sheetRoot.querySelector(".sheet-panel");
    if (!panel) return;
    var items = Array.prototype.filter.call(panel.querySelectorAll("button"), function (b) { return !b.disabled; });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  }

  // ---------- toast and celebration ----------

  function showToast(text, withUndo) {
    clearTimeout(timers.toast);
    toastEl.innerHTML = withUndo ? V.toast(text) : "<span>" + V.esc(text) + "</span>";
    toastEl.classList.add("show");
    document.body.classList.add("has-toast");
    timers.toast = setTimeout(hideToast, withUndo ? TOAST_UNDO_MS : TOAST_MS);
  }

  function hideToast() {
    clearTimeout(timers.toast);
    toastEl.classList.remove("show");
    document.body.classList.remove("has-toast");
  }

  function celebrate() {
    try { if (navigator.vibrate) navigator.vibrate([30, 50, 30]); } catch (e) { /* not supported */ }
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var colors = ["#F2B79A", "#9FD6BC", "#A9BFEE", "#C9B1E6", "#F3D98E"];
    for (var i = 0; i < 56; i++) {
      var p = document.createElement("i");
      p.style.left = Math.random() * 100 + "%";
      p.style.background = colors[i % colors.length];
      p.style.setProperty("--x", Math.round(Math.random() * 160 - 80) + "px");
      p.style.setProperty("--r", Math.round(Math.random() * 720 - 360) + "deg");
      p.style.setProperty("--d", (1.3 + Math.random() * 1.1).toFixed(2) + "s");
      p.style.animationDelay = (Math.random() * 0.25).toFixed(2) + "s";
      confettiEl.appendChild(p);
    }
    setTimeout(function () { confettiEl.innerHTML = ""; }, 2900);
  }

  // ---------- turn flow ----------

  function resetView() {
    clearTimeout(timers.hold);
    ui.viewTeam = null;
    ui.board = false;
    ui.holdTeam = null;
    ui.justScored = null;
  }

  function finishHold() {
    clearTimeout(timers.hold);
    if (ui.holdTeam === null) return;
    ui.holdTeam = null;
    ui.justScored = null;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openBox(team, boxId) {
    // A tap during the handover belongs to the team whose turn it is now.
    if (ui.holdTeam !== null) {
      finishHold();
      if (!S.game || S.isOver()) return;
      team = S.currentTeam();
    }
    var box = R.BOX_BY_ID[boxId];
    var entry = S.entriesFor(team)[boxId];
    if (!box) return;
    if (!entry && (team !== S.currentTeam() || S.isOver())) return;
    openSheet({ type: "pick", team: team, box: boxId, amend: !!entry }, V.pickSheet(team, box, entry));
  }

  function describe(team, box, points, scratched) {
    var name = S.teamName(team);
    var what = box.label.toLowerCase();
    if (box.celebrate && !scratched) return "Knuffle! " + name + " scored " + points;
    return scratched ? name + " scratched " + what : name + " scored " + points + " in " + what;
  }

  function pick(points, scratched) {
    var sheet = ui.sheet;
    if (!sheet || sheet.type !== "pick") return;
    var box = R.BOX_BY_ID[sheet.box];
    closeSheet();

    if (sheet.amend) {
      if (S.amend(sheet.team, sheet.box, points, scratched)) {
        ui.justScored = { team: sheet.team, box: sheet.box };
        render();
        ui.justScored = null;
        showToast(V.possessive(S.teamName(sheet.team)) + " " + box.label.toLowerCase() + (scratched ? " scratched" : " changed to " + points), false);
      }
      return;
    }

    var entry = S.score(sheet.box, points, scratched);
    if (!entry) return;
    ui.viewTeam = null;
    ui.board = false;
    ui.holdTeam = entry.team;
    ui.justScored = { team: entry.team, box: entry.box };
    render();
    showToast(describe(entry.team, box, points, scratched), true);
    if (box.celebrate && !scratched) celebrate();
    timers.hold = setTimeout(finishHold, HOLD_MS);
  }

  function clearBox() {
    var sheet = ui.sheet;
    var result, box, name;
    if (!sheet || sheet.type !== "pick" || !sheet.amend) return;
    closeSheet();
    if (S.refill()) {
      showToast("Pick a replacement box first", false);
      return;
    }
    result = S.clear(sheet.team, sheet.box);
    if (!result) return;
    resetView();
    hideToast();
    box = R.BOX_BY_ID[result.entry.box];
    name = S.teamName(result.entry.team);
    if (result.kind === "last") {
      render();
      showToast("Removed: " + describe(result.entry.team, box, result.entry.points, result.entry.scratched), S.game.log.length > 0);
    } else {
      ui.viewTeam = null;
      render();
      showToast(name + " can pick a replacement for " + box.label.toLowerCase(), false);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function undo() {
    var removed, box;
    if (S.canUndoReplacement()) {
      removed = S.undoReplacement();
      resetView();
      hideToast();
      render();
      if (removed) {
        box = R.BOX_BY_ID[removed.box];
        showToast(S.teamName(removed.team) + " can pick a replacement box", false);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }
    removed = S.undo();
    resetView();
    hideToast();
    render();
    if (removed) {
      box = R.BOX_BY_ID[removed.box];
      showToast("Removed: " + describe(removed.team, box, removed.points, removed.scratched), S.game.log.length > 0);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function undoLast() {
    var removed, box;
    removed = S.undo();
    resetView();
    hideToast();
    render();
    if (removed) {
      box = R.BOX_BY_ID[removed.box];
      showToast("Removed: " + describe(removed.team, box, removed.points, removed.scratched), S.game.log.length > 0);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function startGame(teams) {
    S.newGame(teams);
    resetView();
    hideToast();
    render();
    window.scrollTo({ top: 0 });
  }

  function backToSetup() {
    var game = S.game;
    if (game) {
      // Put teams back in their colour slots, and remember who started.
      var bySlot = game.teams.slice().sort(function (a, b) {
        return R.TEAM_COLORS.indexOf(a.color) - R.TEAM_COLORS.indexOf(b.color);
      });
      ui.draft = {
        count: game.teams.length,
        names: bySlot.map(function (t) { return t.name; }),
        first: Math.max(0, bySlot.indexOf(game.teams[0]))
      };
    }
    S.endGame();
    resetView();
    hideToast();
    render();
    window.scrollTo({ top: 0 });
  }

  // ---------- appearance (light / dark) ----------

  var THEME_KEY = "knuffle.theme";
  var darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function themePref() {
    try {
      var v = localStorage.getItem(THEME_KEY);
      return v === "light" || v === "dark" ? v : "auto";
    } catch (e) {
      return "auto";
    }
  }

  function applyTheme() {
    var pref = themePref();
    var dark = pref === "dark" || (pref === "auto" && !!darkQuery && darkQuery.matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    var meta = document.getElementById("themeColor");
    if (meta) meta.setAttribute("content", dark ? "#171615" : "#FBF7F4");
  }

  function setTheme(pref) {
    try {
      if (pref === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, pref);
    } catch (e) { /* can't remember it, but still switch for now */ }
    applyTheme();
    if (pref !== "auto" && themePref() !== pref) {
      // Storage is blocked: apply the choice for this visit anyway.
      document.documentElement.setAttribute("data-theme", pref);
    }
  }

  if (darkQuery) {
    var onDeviceChange = function () { if (themePref() === "auto") applyTheme(); };
    if (darkQuery.addEventListener) darkQuery.addEventListener("change", onDeviceChange);
    else if (darkQuery.addListener) darkQuery.addListener(onDeviceChange);
  }

  // ---------- who goes first ----------

  var rolling = false;

  function rotate(list, k) {
    return list.slice(k).concat(list.slice(0, k));
  }

  /** Picks a random starter, with a short "rolling" highlight unless reduced motion is on. */
  function rollForFirst() {
    if (rolling) return;
    var n = ui.draft.count;
    var pick = Math.floor(Math.random() * n);
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var base = 10 + n * 2;
    var steps = reduce ? 0 : base + (((pick - base) % n) + n) % n; // steps % n === pick, so it lands on `pick`
    var i = 0;
    var opts = root.querySelectorAll("[data-first]");

    function show(idx) {
      Array.prototype.forEach.call(opts, function (o, j) {
        o.setAttribute("aria-checked", String(j === idx));
        o.classList.toggle("rolling", j === idx);
      });
    }

    function finish() {
      rolling = false;
      ui.draft.first = pick;
      render();
      var name = (ui.draft.names[pick] || "").trim() || "Team " + (pick + 1);
      showToast(name + " goes first", false);
    }

    if (!steps) { finish(); return; }
    rolling = true;
    (function tick() {
      show(i % n);
      if (i >= steps) { setTimeout(finish, 250); return; }
      i++;
      setTimeout(tick, 45 + i * 4);
    })();
  }

  // ---------- events ----------

  var actions = {
    "set-count": function (el) {
      ui.draft.count = Number(el.getAttribute("data-count"));
      if (ui.draft.first >= ui.draft.count) ui.draft.first = 0;
      render();
    },
    "set-first": function (el) {
      if (rolling) return;
      ui.draft.first = Number(el.getAttribute("data-first"));
      render();
    },
    "random-first": rollForFirst,
    start: function () {
      if (rolling) return;
      // Colours stay with their slot; the order is rotated so the chosen team plays first.
      var teams = [];
      for (var i = 0; i < ui.draft.count; i++) teams.push({ name: ui.draft.names[i] || "", color: R.TEAM_COLORS[i] });
      startGame(rotate(teams, ui.draft.first));
    },
    "view-team": function (el) {
      // The highlighted chip is the team who just scored. That tap only ends the hold.
      if (ui.holdTeam !== null) {
        finishHold();
        return;
      }
      var t = Number(el.getAttribute("data-team"));
      ui.board = false;
      ui.viewTeam = t === S.currentTeam() ? null : t;
      render();
    },
    "toggle-board": function () {
      if (ui.holdTeam !== null) finishHold();
      ui.board = !ui.board;
      ui.viewTeam = null;
      render();
    },
    "ask-new-game": function () {
      openSheet(
        { type: "confirm", onConfirm: backToSetup },
        S.isOver()
          ? V.confirmSheet("Start a new game?", "This game is saved in your history.", "New game", "Cancel")
          : V.confirmSheet("End this game?", "Unfinished games aren’t saved, so these scores will be lost.", "End game", "Keep playing")
      );
    },
    "open-theme": function () {
      openSheet({ type: "theme" }, V.themeSheet(themePref()));
    },
    "set-theme": function (el) {
      var pref = el.getAttribute("data-theme-value");
      setTheme(pref);
      Array.prototype.forEach.call(sheetRoot.querySelectorAll("[data-theme-value]"), function (b) {
        b.setAttribute("aria-checked", String(b === el));
      });
    },
    "open-history": function () {
      if (ui.holdTeam !== null) finishHold();
      hideToast();
      ui.history = { tab: "teams", gameId: null };
      render();
      window.scrollTo({ top: 0 });
    },
    "close-history": function () {
      ui.history = null;
      render();
      window.scrollTo({ top: 0 });
    },
    "history-tab": function (el) {
      ui.history.tab = el.getAttribute("data-tab");
      render();
    },
    "open-game": function (el) {
      ui.history.gameId = el.getAttribute("data-game");
      render();
      window.scrollTo({ top: 0 });
    },
    "close-game": function () {
      ui.history.gameId = null;
      render();
    },
    "ask-delete-game": function (el) {
      var id = el.getAttribute("data-game");
      openSheet(
        { type: "confirm", onConfirm: function () {
          H.remove(id);
          ui.history.gameId = null;
          render();
          showToast("Game deleted", false);
        } },
        V.confirmSheet("Delete this game?", "It will be removed from your history and stats. This can’t be undone.", "Delete game")
      );
    },
    "ask-clear-history": function () {
      openSheet(
        { type: "confirm", onConfirm: function () {
          H.clear();
          render();
          showToast("History deleted", false);
        } },
        V.confirmSheet("Delete all history?", "Every saved game and all team stats on this device will be removed. Export a backup first if you might want them back. This can’t be undone.", "Delete all")
      );
    },
    "export-history": function () {
      var blob = new Blob([H.exportJson()], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "knuffle-history-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast("Backup exported", false);
    },
    "import-history": function () {
      var input = document.getElementById("importFile");
      if (input) input.click();
    },
    "use-name": function (el) {
      var name = el.getAttribute("data-name");
      for (var i = 0; i < ui.draft.count; i++) {
        if (!(ui.draft.names[i] || "").trim()) {
          ui.draft.names[i] = name;
          break;
        }
      }
      render();
    },
    "open-box": function (el) {
      openBox(Number(el.getAttribute("data-team")), el.getAttribute("data-box"));
    },
    pick: function (el) {
      if (el.hasAttribute("data-scratch")) pick(0, true);
      else pick(Number(el.getAttribute("data-points")), false);
    },
    "clear-box": clearBox,
    "close-sheet": closeSheet,
    confirm: function () {
      var sheet = ui.sheet;
      closeSheet();
      if (sheet && sheet.onConfirm) sheet.onConfirm();
    },
    undo: undo,
    "undo-last": undoLast,
    "play-again": function () {
      // The next team round the table starts the new game.
      var teams = S.game.teams.map(function (t) { return { name: t.name, color: t.color }; });
      startGame(rotate(teams, 1));
    },
    "new-teams": backToSetup
  };

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    var fn = actions[el.getAttribute("data-action")];
    if (fn) fn(el);
  });

  document.addEventListener("change", function (e) {
    if (e.target.id !== "importFile" || !e.target.files || !e.target.files[0]) return;
    var input = e.target;
    var file = input.files[0];
    if (file.size > 5 * 1024 * 1024) {
      input.value = "";
      showToast("That file is too large to be a Knuffle backup", false);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var result = H.importJson(String(reader.result));
        render();
        showToast(result.added === 1 ? "Imported 1 game" : "Imported " + result.added + " games", false);
      } catch (err) {
        showToast("That file isn’t a Knuffle backup", false);
      }
      input.value = "";
    };
    reader.onerror = function () {
      input.value = "";
      showToast("Couldn’t read that file", false);
    };
    reader.readAsText(file);
  });

  document.addEventListener("input", function (e) {
    var i = e.target.getAttribute && e.target.getAttribute("data-name-index");
    if (i === null || i === undefined) return;
    var idx = Number(i);
    var start = e.target.selectionStart;
    var end = e.target.selectionEnd;
    ui.draft.names[idx] = e.target.value;
    if (root.getAttribute("data-screen") === "setup") {
      // Redraw so Recent comes back when a prefilled name is cleared, without losing the caret.
      render();
      var again = root.querySelector('[data-name-index="' + idx + '"]');
      if (again) {
        again.focus({ preventScroll: true });
        if (again.setSelectionRange && start !== null && start !== undefined) again.setSelectionRange(start, end);
      }
      return;
    }
    var label = root.querySelector('[data-first="' + i + '"] span');
    if (label) label.textContent = e.target.value.trim() || "Team " + (Number(i) + 1);
  });

  document.addEventListener("keydown", function (e) {
    if (ui.sheet) {
      if (e.key === "Escape") { e.preventDefault(); closeSheet(); }
      else if (e.key === "Tab") trapFocus(e);
      return;
    }
    var i = e.target.getAttribute && e.target.getAttribute("data-name-index");
    if (e.key === "Enter" && i !== null && i !== undefined) {
      e.preventDefault();
      var next = root.querySelector('[data-name-index="' + (Number(i) + 1) + '"]');
      if (next) next.focus();
      else actions.start();
    }
  });

  // ---------- start ----------

  S.load();
  render();
})(window.Knuffle);
