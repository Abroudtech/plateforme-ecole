/**
 * Jeux éducatifs de l'espace élève. Les questions sont fabriquées ici (sans
 * réseau ni IA) et adaptées au niveau de l'élève : 1 = 1re année ... 6 = 6e
 * (primaire), 7 à 9 = collège, 10 à 13 = lycée. À partir du collège, les jeux
 * changent de contenu (nombres relatifs, équations, conjugaison, contraires).
 * Chaque partie compte 10 questions ; 1 bonne réponse = 1 point.
 */

export const GAME_KEYS = ["calcul", "tables", "lettres", "mots"] as const;
export type GameKey = (typeof GAME_KEYS)[number];
export const QUESTIONS_PER_GAME = 10;
/** Parties qui rapportent des points, par jeu et par jour. */
export const SCORED_GAMES_PER_DAY = 5;

export type Question = {
  /** Texte de la question (opération, mot à compléter...). */
  prompt: string;
  /** Image (émoji) qui accompagne la question. */
  emoji?: string;
  choices: string[];
  answer: number;
  /** Consigne courte affichée au-dessus de la question (collège et lycée). */
  hint?: string;
  /** Sens d'écriture de la question et des choix. */
  dir: "rtl" | "ltr";
};

export function isGameKey(v: string): v is GameKey {
  return (GAME_KEYS as readonly string[]).includes(v);
}

type Rng = () => number;

const int = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

function shuffle<T>(rng: Rng, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Bonne réponse + deux ou trois réponses proches et différentes. */
function numberChoices(rng: Rng, answer: number, count = 4): { choices: string[]; answer: number } {
  const set = new Set<number>([answer]);
  const spread = Math.max(3, Math.round(Math.abs(answer) * 0.15));
  let guard = 0;
  while (set.size < count && guard++ < 100) {
    const delta = int(rng, 1, spread) * (rng() < 0.5 ? -1 : 1);
    const v = answer + delta;
    if (v >= 0) set.add(v);
  }
  const values = shuffle(rng, [...set]);
  return { choices: values.map(String), answer: values.indexOf(answer) };
}

/** Premier niveau du collège (7e année de base). */
export const MIDDLE_LEVEL = 7;
/** Premier niveau du lycée (1re année secondaire). */
const SECONDARY_LEVEL = 10;

/** Nombre relatif tel qu'on l'écrit au collège : « −7 », entre parenthèses dans un calcul. */
const signed = (n: number) => (n < 0 ? `−${-n}` : String(n));
const par = (n: number) => (n < 0 ? `(${signed(n)})` : String(n));

/** Comme numberChoices, mais les réponses peuvent être négatives (l'opposé est un piège classique). */
function signedChoices(rng: Rng, answer: number, count = 4, traps: number[] = [-answer]): { choices: string[]; answer: number } {
  const set = new Set<number>([answer]);
  for (const t of traps) if (t !== answer) set.add(t);
  const spread = Math.max(3, Math.round(Math.abs(answer) * 0.15));
  let guard = 0;
  while (set.size < count && guard++ < 100) set.add(answer + int(rng, 1, spread) * (rng() < 0.5 ? -1 : 1));
  const values = shuffle(rng, [...set].slice(0, count));
  return { choices: values.map(signed), answer: values.indexOf(answer) };
}

// --- Calcul éclair -----------------------------------------------------------

/** Collège et lycée : relatifs, priorités, puissances, équations, pourcentages, racines. */
function advancedCalcQuestion(rng: Rng, level: number): Question {
  const lycee = level >= SECONDARY_LEVEL;
  const kinds = ["relatifs", "priorites", "puissances", "equation", ...(level >= 8 ? ["pourcentage"] : []), ...(lycee ? ["racine"] : [])];
  const kind = kinds[int(rng, 0, kinds.length - 1)];
  const range = lycee ? 30 : level >= 8 ? 20 : 12;
  switch (kind) {
    case "relatifs": {
      const op = (["+", "-", "×"] as const)[int(rng, 0, 2)];
      let a = int(rng, -range, range) || 3;
      let b = int(rng, -range, range) || -4;
      if (op === "×") {
        a = int(rng, -12, 12) || 5;
        b = int(rng, -9, 9) || -2;
      }
      if (a >= 0 && b >= 0) b = -b || -1; // au moins un nombre négatif
      const r = op === "+" ? a + b : op === "-" ? a - b : a * b;
      return { prompt: `${par(a)} ${op === "-" ? "−" : op} ${par(b)} = ?`, ...signedChoices(rng, r), dir: "ltr" };
    }
    case "priorites": {
      const a = int(rng, 1, 20);
      const b = int(rng, 2, 9);
      const c = int(rng, 2, 9);
      if (lycee && rng() < 0.5) {
        const d = int(rng, 1, 9);
        return { prompt: `(${a} − ${d}) × ${b} = ?`, ...signedChoices(rng, (a - d) * b, 4, [a - d * b]), dir: "ltr" };
      }
      // Piège : calculer de gauche à droite sans la priorité de la multiplication.
      return { prompt: `${a} + ${b} × ${c} = ?`, ...signedChoices(rng, a + b * c, 4, [(a + b) * c]), dir: "ltr" };
    }
    case "puissances": {
      const sup = ["", "", "²", "³", "⁴", "⁵", "⁶"];
      if (rng() < 0.5) {
        const a = int(rng, 2, lycee ? 20 : 15);
        return { prompt: `${a}² = ?`, ...signedChoices(rng, a * a, 4, [2 * a]), dir: "ltr" };
      }
      const base = int(rng, 2, 3);
      const e = base === 2 ? int(rng, 3, 6) : int(rng, 2, 4);
      const sign = lycee && rng() < 0.4 ? -1 : 1;
      const r = (sign * base) ** e;
      return { prompt: `${par(sign * base)}${sup[e]} = ?`, ...signedChoices(rng, r), dir: "ltr" };
    }
    case "equation": {
      const x = level >= 8 ? int(rng, -9, 12) : int(rng, 1, 12);
      const a = int(rng, 2, lycee ? 9 : 6);
      const b = int(rng, -15, 15) || 4;
      const c = a * x + b;
      const left = `${a}x ${b < 0 ? "−" : "+"} ${Math.abs(b)}`;
      return { prompt: `${left} = ${signed(c)}`, hint: "x = ?", ...signedChoices(rng, x), dir: "ltr" };
    }
    case "pourcentage": {
      const pct = [5, 10, 20, 25, 50, 75][int(rng, 0, 5)];
      const unit = 100 / [5, 10, 20, 25, 50, 25][[5, 10, 20, 25, 50, 75].indexOf(pct)];
      const base = unit * int(rng, 1, 12);
      return { prompt: `${pct} % de ${base} = ?`, ...signedChoices(rng, (pct * base) / 100, 4, [base - (pct * base) / 100]), dir: "ltr" };
    }
    default: {
      const r = int(rng, 2, 20);
      return { prompt: `√${r * r} = ?`, ...signedChoices(rng, r), dir: "ltr" };
    }
  }
}

function calcQuestion(rng: Rng, level: number): Question {
  if (level >= MIDDLE_LEVEL) return advancedCalcQuestion(rng, level);
  const lvl = Math.min(6, Math.max(1, level));
  const ops: ("+" | "-" | "×" | "÷")[] = lvl <= 2 ? ["+", "-"] : lvl === 3 ? ["+", "-", "×"] : ["+", "-", "×", "÷"];
  const op = ops[int(rng, 0, ops.length - 1)];
  const max = [20, 100, 1000, 10000, 100000, 100000][lvl - 1];
  let a: number, b: number, r: number;
  switch (op) {
    case "+":
      a = int(rng, 1, max / 2);
      b = int(rng, 1, max / 2);
      r = a + b;
      break;
    case "-":
      a = int(rng, 2, max);
      b = int(rng, 1, a - 1);
      r = a - b;
      break;
    case "×":
      a = int(rng, 2, lvl <= 3 ? 10 : lvl === 4 ? 99 : 999);
      b = int(rng, 2, lvl <= 4 ? 9 : 12);
      r = a * b;
      break;
    default:
      b = int(rng, 2, lvl <= 4 ? 9 : 12);
      r = int(rng, 2, lvl <= 4 ? 12 : 99);
      a = b * r;
  }
  return { prompt: `${a} ${op} ${b} = ?`, ...numberChoices(rng, r), dir: "ltr" };
}

// --- Tables de multiplication -----------------------------------------------

function tableQuestion(rng: Rng, level: number): Question {
  if (level >= MIDDLE_LEVEL) {
    // Collège et lycée : carrés et grandes tables (11 à 15, puis jusqu'à 25).
    const top = level >= SECONDARY_LEVEL ? 25 : 15;
    const a = int(rng, 11, top);
    const b = rng() < 0.4 ? a : int(rng, 3, 12);
    return { prompt: `${a} × ${b} = ?`, ...numberChoices(rng, a * b), dir: "ltr" };
  }
  const top = level <= 2 ? 5 : 10;
  const a = int(rng, 2, top);
  const b = int(rng, 1, 10);
  return { prompt: `${a} × ${b} = ?`, ...numberChoices(rng, a * b), dir: "ltr" };
}

// --- Lettres (arabe) : retrouver la lettre qui manque --------------------------

const AR_WORDS: [string, string][] = [
  ["قلم", "✏️"], ["كتاب", "📖"], ["شمس", "☀️"], ["قمر", "🌙"], ["بيت", "🏠"], ["باب", "🚪"],
  ["سمكة", "🐟"], ["تفاحة", "🍎"], ["موز", "🍌"], ["قطّ", "🐱"], ["كلب", "🐶"], ["حصان", "🐴"],
  ["أسد", "🦁"], ["فيل", "🐘"], ["زرافة", "🦒"], ["شجرة", "🌳"], ["وردة", "🌹"], ["نجمة", "⭐"],
  ["سيّارة", "🚗"], ["طائرة", "✈️"], ["قطار", "🚆"], ["كرة", "⚽"], ["ساعة", "⏰"], ["مفتاح", "🔑"],
  ["حليب", "🥛"], ["خبز", "🍞"], ["جبل", "⛰️"], ["بحر", "🌊"], ["مدرسة", "🏫"], ["عين", "👁️"],
];
const AR_LETTERS = "بتثجحخدذرزسشصضطظعغفقكلمنهوي".split("");

function letterQuestion(rng: Rng): Question {
  const [word, emoji] = AR_WORDS[int(rng, 0, AR_WORDS.length - 1)];
  const chars = [...word];
  // On cache une lettre « simple » (pas de hamza ni de chadda).
  const positions = chars.map((c, i) => (AR_LETTERS.includes(c) ? i : -1)).filter((i) => i >= 0);
  const pos = positions[int(rng, 0, positions.length - 1)];
  const missing = chars[pos];
  const others = shuffle(rng, AR_LETTERS.filter((l) => l !== missing)).slice(0, 2);
  const choices = shuffle(rng, [missing, ...others]);
  const shown = chars.map((c, i) => (i === pos ? "ـ؟ـ" : c)).join("");
  return { prompt: shown, emoji, choices, answer: choices.indexOf(missing), dir: "rtl" };
}

// --- Mots (français) : choisir le mot qui correspond à l'image -----------------

const FR_WORDS: [string, string][] = [
  ["une pomme", "🍎"], ["un chat", "🐱"], ["un chien", "🐶"], ["le soleil", "☀️"], ["une maison", "🏠"],
  ["un livre", "📖"], ["une voiture", "🚗"], ["une fleur", "🌸"], ["un poisson", "🐟"], ["un arbre", "🌳"],
  ["la lune", "🌙"], ["une étoile", "⭐"], ["un ballon", "⚽"], ["du pain", "🍞"], ["du lait", "🥛"],
  ["un train", "🚆"], ["un avion", "✈️"], ["une clé", "🔑"], ["un cheval", "🐴"], ["un lion", "🦁"],
  ["un éléphant", "🐘"], ["une banane", "🍌"], ["une orange", "🍊"], ["un crayon", "✏️"], ["une école", "🏫"],
  ["la mer", "🌊"], ["une montagne", "⛰️"], ["un gâteau", "🎂"], ["un oiseau", "🐦"], ["une porte", "🚪"],
];

function wordQuestion(rng: Rng): Question {
  const picks = shuffle(rng, FR_WORDS).slice(0, 3);
  const [word, emoji] = picks[0];
  const choices = shuffle(rng, picks.map((p) => p[0]));
  return { prompt: "?", emoji, choices, answer: choices.indexOf(word), dir: "ltr" };
}

// --- Collège et lycée : les contraires (arabe) ------------------------------------

/** Paires de mots contraires (الأضداد). */
const AR_OPPOSITES: [string, string][] = [
  ["كبير", "صغير"], ["طويل", "قصير"], ["سريع", "بطيء"], ["قويّ", "ضعيف"], ["غنيّ", "فقير"],
  ["سهل", "صعب"], ["حارّ", "بارد"], ["قريب", "بعيد"], ["نظيف", "وسخ"], ["جديد", "قديم"],
  ["فرح", "حزن"], ["نهار", "ليل"], ["صدق", "كذب"], ["شجاع", "جبان"], ["نجاح", "فشل"],
  ["نور", "ظلام"], ["حرب", "سلم"], ["دخل", "خرج"], ["صعد", "نزل"], ["فتح", "أغلق"],
  ["ربح", "خسر"], ["أمانة", "خيانة"], ["كثير", "قليل"], ["ثقيل", "خفيف"], ["واسع", "ضيّق"],
  ["عدل", "ظلم"], ["علم", "جهل"], ["حلو", "مرّ"], ["ضحك", "بكى"], ["تذكّر", "نسي"],
  ["شرق", "غرب"], ["شمال", "جنوب"], ["أوّل", "آخر"], ["حياة", "موت"], ["حبّ", "كره"],
  ["بداية", "نهاية"], ["ممتلئ", "فارغ"], ["مبكّر", "متأخّر"], ["أبيض", "أسود"], ["حاضر", "غائب"],
];

function oppositeQuestion(rng: Rng): Question {
  const i = int(rng, 0, AR_OPPOSITES.length - 1);
  const flip = rng() < 0.5;
  const [word, answer] = flip ? [AR_OPPOSITES[i][1], AR_OPPOSITES[i][0]] : AR_OPPOSITES[i];
  const others = shuffle(rng, AR_OPPOSITES.filter((_, j) => j !== i)).slice(0, 2).map((p) => p[int(rng, 0, 1)]);
  const choices = shuffle(rng, [answer, ...others]);
  return { prompt: word, hint: "ما ضدّ هذه الكلمة؟", choices, answer: choices.indexOf(answer), dir: "rtl" };
}

// --- Collège et lycée : conjugaison (français) -------------------------------------

const PRONOUNS = ["je", "tu", "il", "nous", "vous", "elles"];
const FUTURE_ENDINGS = ["ai", "as", "a", "ons", "ez", "ont"];
const IMPERFECT_ENDINGS = ["ais", "ais", "ait", "ions", "iez", "aient"];

/** Verbe : infinitif, présent (6 formes), radical du futur, radical de l'imparfait. */
const VERBS: [string, string, string, string][] = [
  ["être", "suis es est sommes êtes sont", "ser", "ét"],
  ["avoir", "ai as a avons avez ont", "aur", "av"],
  ["aller", "vais vas va allons allez vont", "ir", "all"],
  ["faire", "fais fais fait faisons faites font", "fer", "fais"],
  ["finir", "finis finis finit finissons finissez finissent", "finir", "finiss"],
  ["prendre", "prends prends prend prenons prenez prennent", "prendr", "pren"],
  ["venir", "viens viens vient venons venez viennent", "viendr", "ven"],
  ["pouvoir", "peux peux peut pouvons pouvez peuvent", "pourr", "pouv"],
  ["vouloir", "veux veux veut voulons voulez veulent", "voudr", "voul"],
  ["chanter", "chante chantes chante chantons chantez chantent", "chanter", "chant"],
  ["dire", "dis dis dit disons dites disent", "dir", "dis"],
  ["voir", "vois vois voit voyons voyez voient", "verr", "voy"],
  ["savoir", "sais sais sait savons savez savent", "saur", "sav"],
  ["partir", "pars pars part partons partez partent", "partir", "part"],
];

export const TENSES = ["présent", "futur", "imparfait"] as const;

/** Les 6 formes d'un verbe à un temps donné (je, tu, il, nous, vous, elles). */
export function conjugate(verb: (typeof VERBS)[number], tense: (typeof TENSES)[number]): string[] {
  const [, present, future, imperfect] = verb;
  if (tense === "présent") return present.split(" ");
  if (tense === "futur") return FUTURE_ENDINGS.map((e) => future + e);
  return IMPERFECT_ENDINGS.map((e) => imperfect + e);
}

function conjugationQuestion(rng: Rng): Question {
  const verb = VERBS[int(rng, 0, VERBS.length - 1)];
  const tense = TENSES[int(rng, 0, TENSES.length - 1)];
  const forms = conjugate(verb, tense);
  const person = int(rng, 0, 5);
  const answer = forms[person];
  // Pièges : la même personne à un autre temps, ou une autre personne au même temps.
  const traps = [...TENSES.filter((t) => t !== tense).map((t) => conjugate(verb, t)[person]), ...forms];
  const others = shuffle(rng, [...new Set(traps.filter((f) => f !== answer))]).slice(0, 2);
  const choices = shuffle(rng, [answer, ...others]);
  const pronoun = person === 0 && /^[aeéêiouh]/.test(answer) ? "j'" : PRONOUNS[person];
  return { prompt: `${pronoun} …`, hint: `${verb[0]} · ${tense}`, choices, answer: choices.indexOf(answer), dir: "ltr" };
}

/** Les 10 questions d'une partie. `rng` permet des tests reproductibles. */
export function makeQuestions(game: GameKey, level: number, rng: Rng = Math.random): Question[] {
  return Array.from({ length: QUESTIONS_PER_GAME }, () => {
    switch (game) {
      case "calcul":
        return calcQuestion(rng, level);
      case "tables":
        return tableQuestion(rng, level);
      case "lettres":
        return level >= MIDDLE_LEVEL ? oppositeQuestion(rng) : letterQuestion(rng);
      case "mots":
        return level >= MIDDLE_LEVEL ? conjugationQuestion(rng) : wordQuestion(rng);
    }
  });
}

/** Petit générateur pseudo-aléatoire déterministe (tests). */
export function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * Niveau de jeu à partir du code du niveau scolaire : P1 ... P6 → 1 à 6,
 * C7 ... C9 → 7 à 9 (collège), S1 ... S4 → 10 à 13 (lycée).
 */
export function levelNumber(code: string | null | undefined): number {
  const c = code ?? "";
  if (c === "PREP") return 1;
  const m = /^([PCS])(\d)$/.exec(c);
  if (!m) return 6;
  const n = Number(m[2]);
  return m[1] === "S" ? 9 + n : n;
}
