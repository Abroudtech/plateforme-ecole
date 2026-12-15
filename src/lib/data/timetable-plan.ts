import "server-only";
import { db } from "@/lib/db";
import { getClassCurriculum } from "@/lib/data/grades";
import { DAYS, parseTime } from "@/lib/timetable";
import { generateTimetable, type GeneratorNeed, type GeneratorSettings } from "@/lib/timetable-generator";

/**
 * Réglages de la génération automatique d'un emploi du temps, lus depuis
 * l'adresse de la page (aperçu) ou depuis le formulaire (enregistrement) :
 * les deux passent par ici pour donner exactement le même résultat.
 */

type Cls = { id: string; schoolId: string; academicYearId: string; gradeLevelId: string; trackId: string | null };
type Read = (key: string) => string | null;

export const DEFAULTS = { ms: "08:00", me: "12:00", as: "14:00", ae: "17:00" };

/** Valeurs proposées au départ : heures du programme (ou déjà placées) et enseignant habituel. */
export async function generatorDefaults(cls: Cls) {
  const [curriculum, entries] = await Promise.all([
    getClassCurriculum(cls.schoolId, cls),
    db.timetableEntry.findMany({ where: { schoolId: cls.schoolId, classGroupId: cls.id } }),
  ]);
  const rows = curriculum.map((c) => {
    const mine = entries.filter((e) => e.subjectId === c.subjectId);
    const placedHours = mine.reduce((s, e) => s + (e.endMinute - e.startMinute) / 60, 0);
    // Enseignant le plus présent dans cette matière pour cette classe.
    const counts = new Map<string, number>();
    for (const e of mine) if (e.teacherId) counts.set(e.teacherId, (counts.get(e.teacherId) ?? 0) + 1);
    const teacherId = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    const hours = c.hoursPerWeek != null ? Number(c.hoursPerWeek) : placedHours;
    return { subject: c.subject, subjectId: c.subjectId, coefficient: Number(c.coefficient), hours, teacherId };
  });
  const usedSaturday = entries.some((e) => e.dayOfWeek === 6);
  return { rows, days: usedSaturday || entries.length === 0 ? [...DAYS] : [1, 2, 3, 4, 5], roomId: entries.find((e) => e.roomId)?.roomId ?? "" };
}

export type PlanInput = {
  needs: (GeneratorNeed & { hours: number })[];
  settings: GeneratorSettings;
};

/** Lit les réglages ; renvoie null si une heure est invalide. */
export async function readPlan(cls: Cls, read: Read): Promise<PlanInput | null> {
  const curriculum = await getClassCurriculum(cls.schoolId, cls);
  const [teachers, rooms] = await Promise.all([
    db.teacher.findMany({ where: { schoolId: cls.schoolId, isActive: true }, select: { id: true } }),
    db.room.findMany({ where: { schoolId: cls.schoolId }, select: { id: true } }),
  ]);
  const teacherIds = new Set(teachers.map((t) => t.id));
  const needs = curriculum.map((c) => {
    const raw = Number((read(`h_${c.subjectId}`) ?? "").replace(",", "."));
    const hours = Number.isFinite(raw) ? Math.min(20, Math.max(0, Math.round(raw * 2) / 2)) : 0;
    const t = read(`t_${c.subjectId}`) ?? "";
    return { subjectId: c.subjectId, teacherId: teacherIds.has(t) ? t : null, minutes: hours * 60, weight: Number(c.coefficient), hours };
  });
  const time = (k: keyof typeof DEFAULTS) => parseTime(read(k) || DEFAULTS[k]);
  const ms = time("ms");
  const me = time("me");
  const as = read("as") === "" ? null : time("as");
  const ae = read("ae") === "" ? null : time("ae");
  if (ms === null || me === null || me <= ms) return null;
  const days = DAYS.filter((d) => read(`d${d}`) === "1");
  const roomId = read("salle") ?? "";
  return {
    needs,
    settings: {
      days: days.length ? days : [1, 2, 3, 4, 5],
      morning: [ms, me],
      afternoon: as !== null && ae !== null && ae > as ? [as, ae] : null,
      afternoonOff: DAYS.filter((d) => read(`off${d}`) === "1"),
      roomId: rooms.some((r) => r.id === roomId) ? roomId : null,
      variant: Math.max(0, Math.min(5, Number(read("v")) || 0)),
    },
  };
}

/** Cours des autres classes de l'année (un enseignant ou une salle ne peuvent pas être à deux endroits). */
export async function busySlots(cls: Cls) {
  return db.timetableEntry.findMany({
    where: { schoolId: cls.schoolId, classGroupId: { not: cls.id }, classGroup: { academicYearId: cls.academicYearId } },
    select: { dayOfWeek: true, startMinute: true, endMinute: true, teacherId: true, roomId: true },
  });
}

export async function planTimetable(cls: Cls, plan: PlanInput) {
  return generateTimetable(
    plan.needs.filter((n) => n.minutes > 0),
    await busySlots(cls),
    plan.settings,
  );
}
