/**
 * Génération automatique de l'emploi du temps d'une classe.
 *
 * On part des heures par semaine de chaque matière et de l'enseignant qui la
 * fait. Les heures sont découpées en séances (2 h pour les grosses matières,
 * sinon 1 h, et une demi-heure s'il en reste une), puis placées une par une
 * dans la semaine, en respectant :
 * - les horaires de l'école (matin, après-midi, après-midis libres) ;
 * - les autres classes : un enseignant ou une salle ne sont jamais à deux endroits ;
 * - autant que possible, une seule séance par matière et par jour, les matières
 *   principales le matin, des journées équilibrées et sans trous.
 *
 * Le résultat est toujours le même pour les mêmes données (pas de hasard) ;
 * `variant` permet de proposer une autre version.
 *
 * Ce fichier ne dépend ni de la base ni de l'interface : il est testé à part.
 */

import { overlaps } from "./timetable";

export type GeneratorNeed = {
  subjectId: string;
  teacherId: string | null;
  /** Minutes par semaine (multiple de 30). */
  minutes: number;
  /** Coefficient de la matière : les plus importantes passent en premier, le matin. */
  weight: number;
};

export type BusySlot = { dayOfWeek: number; startMinute: number; endMinute: number; teacherId: string | null; roomId: string | null };

export type GeneratorSettings = {
  days: number[];
  morning: [number, number];
  afternoon: [number, number] | null;
  /** Jours sans cours l'après-midi (par ex. samedi). */
  afternoonOff: number[];
  roomId: string | null;
  variant?: number;
};

export type PlacedLesson = {
  subjectId: string;
  teacherId: string | null;
  roomId: string | null;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
};

export type GeneratorResult = { placed: PlacedLesson[]; unplaced: { subjectId: string; minutes: number }[] };

const STEP = 30;

/** Découpe les heures d'une matière en séances. */
export function splitIntoSessions(minutes: number): number[] {
  const out: number[] = [];
  let left = Math.max(0, Math.round(minutes / STEP) * STEP);
  // Grosse matière (4 h ou plus) : séances de 2 h, puis 1 h.
  while (left >= 240 || (out.length > 0 && left >= 120)) {
    out.push(120);
    left -= 120;
  }
  while (left >= 60) {
    out.push(60);
    left -= 60;
  }
  if (left > 0) out.push(left);
  return out;
}

export function generateTimetable(needs: GeneratorNeed[], busy: BusySlot[], settings: GeneratorSettings): GeneratorResult {
  const variant = settings.variant ?? 0;
  const days = [...settings.days].sort((a, b) => a - b);
  // Une autre version : on commence la semaine par un autre jour.
  const dayOrder = days.map((_, i) => days[(i + variant) % days.length]);
  const maxWeight = Math.max(1, ...needs.map((n) => n.weight));

  const segments = (day: number): [number, number][] => {
    const list: [number, number][] = [settings.morning];
    if (settings.afternoon && !settings.afternoonOff.includes(day)) list.push(settings.afternoon);
    return list.filter(([a, b]) => b > a);
  };

  const sessions = needs
    .flatMap((n) => splitIntoSessions(n.minutes).map((length, k) => ({ need: n, length, k })))
    // Les longues séances d'abord, puis les matières principales, puis on alterne les matières.
    .sort((a, b) => b.length - a.length || b.need.weight - a.need.weight || a.k - b.k || a.need.subjectId.localeCompare(b.need.subjectId));

  const placed: PlacedLesson[] = [];
  const unplaced = new Map<string, number>();

  for (const { need, length } of sessions) {
    let best: { score: number; day: number; start: number } | null = null;
    dayOrder.forEach((day, dayIndex) => {
      const dayLessons = placed.filter((p) => p.dayOfWeek === day);
      const load = dayLessons.reduce((s, p) => s + p.endMinute - p.startMinute, 0);
      const sameSubject = dayLessons.some((p) => p.subjectId === need.subjectId);
      segments(day).forEach(([from, to], segIndex) => {
        for (let start = from; start + length <= to; start += STEP) {
          const slot = { dayOfWeek: day, startMinute: start, endMinute: start + length };
          if (dayLessons.some((p) => overlaps(p, slot))) continue;
          const others = [...busy, ...placed];
          if (need.teacherId && others.some((b) => b.teacherId === need.teacherId && overlaps(b, slot))) continue;
          if (settings.roomId && busy.some((b) => b.roomId === settings.roomId && overlaps(b, slot))) continue;
          // Pas de trou : la séance commence au début de la demi-journée ou juste après une autre.
          const glued = start === from || dayLessons.some((p) => p.endMinute === start);
          const score =
            (sameSubject ? 1000 : 0) +
            (glued ? 0 : 40 + (start - from) / STEP) +
            load / 30 +
            (segIndex > 0 ? 6 * (need.weight / maxWeight) : 0) +
            dayIndex * 0.01;
          if (!best || score < best.score) best = { score, day, start };
        }
      });
    });
    if (best) {
      const b = best as { day: number; start: number };
      placed.push({ subjectId: need.subjectId, teacherId: need.teacherId, roomId: settings.roomId, dayOfWeek: b.day, startMinute: b.start, endMinute: b.start + length });
    } else {
      unplaced.set(need.subjectId, (unplaced.get(need.subjectId) ?? 0) + length);
    }
  }

  placed.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);
  return { placed, unplaced: [...unplaced].map(([subjectId, minutes]) => ({ subjectId, minutes })) };
}
