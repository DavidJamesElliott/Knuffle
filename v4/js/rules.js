/* Knuffle rules: the score sheet, what each box accepts, and how a sheet is totalled. */
window.Knuffle = window.Knuffle || {};

(function (K) {
  "use strict";

  var BONUS_THRESHOLD = 63;
  var BONUS_POINTS = 35;
  var TEAM_COLORS = ["peach", "mint", "sky", "lilac"];
  var MAX_TEAMS = TEAM_COLORS.length;
  var MAX_NAME_LENGTH = 24;

  // kind: "upper" = count of one face, "sum" = total of all five dice, "fixed" = set points.
  var BOXES = [
    { id: "ones", label: "Ones", plural: "ones", kind: "upper", face: 1 },
    { id: "twos", label: "Twos", plural: "twos", kind: "upper", face: 2 },
    { id: "threes", label: "Threes", plural: "threes", kind: "upper", face: 3 },
    { id: "fours", label: "Fours", plural: "fours", kind: "upper", face: 4 },
    { id: "fives", label: "Fives", plural: "fives", kind: "upper", face: 5 },
    { id: "sixes", label: "Sixes", plural: "sixes", kind: "upper", face: 6 },
    { id: "threeKind", label: "3 of a kind", short: "3+", kind: "sum" },
    { id: "fourKind", label: "4 of a kind", short: "4+", kind: "sum" },
    { id: "fullHouse", label: "Full house", short: "FH", kind: "fixed", points: 25 },
    { id: "kortStraat", label: "Kort straat", short: "KS", kind: "fixed", points: 30 },
    { id: "langStraat", label: "Lang straat", short: "LS", kind: "fixed", points: 40 },
    { id: "knuffle", label: "Knuffle", short: "KN", kind: "fixed", points: 50, celebrate: true },
    { id: "chance", label: "Chance", short: "CH", kind: "sum" }
  ];

  var BOX_BY_ID = {};
  BOXES.forEach(function (b) { BOX_BY_ID[b.id] = b; });

  var SUM_MIN = 5;
  var SUM_MAX = 30;

  /** The point values a box can be given (scratching, worth 0, is separate). */
  function optionsFor(box) {
    var out = [];
    var i;
    if (box.kind === "upper") {
      for (i = 1; i <= 5; i++) out.push(box.face * i);
    } else if (box.kind === "sum") {
      for (i = SUM_MIN; i <= SUM_MAX; i++) out.push(i);
    } else {
      out.push(box.points);
    }
    return out;
  }

  function isValidEntry(box, points, scratched) {
    if (!box) return false;
    if (scratched) return points === 0;
    return optionsFor(box).indexOf(points) !== -1;
  }

  /** entries: { boxId: { points, scratched } } for one team. */
  function scoreSheet(entries) {
    var upper = 0;
    var lower = 0;
    var filled = 0;
    BOXES.forEach(function (box) {
      var e = entries[box.id];
      if (!e) return;
      filled++;
      if (box.kind === "upper") upper += e.points;
      else lower += e.points;
    });
    var bonus = upper >= BONUS_THRESHOLD ? BONUS_POINTS : 0;
    return { upper: upper, bonus: bonus, lower: lower, total: upper + bonus + lower, filled: filled };
  }

  K.rules = {
    BOXES: BOXES,
    BOX_BY_ID: BOX_BY_ID,
    BONUS_THRESHOLD: BONUS_THRESHOLD,
    BONUS_POINTS: BONUS_POINTS,
    TEAM_COLORS: TEAM_COLORS,
    MAX_TEAMS: MAX_TEAMS,
    MAX_NAME_LENGTH: MAX_NAME_LENGTH,
    ROUNDS: BOXES.length,
    optionsFor: optionsFor,
    isValidEntry: isValidEntry,
    scoreSheet: scoreSheet
  };
})(window.Knuffle);
