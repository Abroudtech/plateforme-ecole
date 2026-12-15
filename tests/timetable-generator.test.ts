import { describe, expect, it } from "vitest";
import { generateTimetable, splitIntoSessions, type GeneratorSettings } from "@/lib/timetable-generator";
import { overlaps } from "@/lib/timetable";

const settings: GeneratorSettings = { days: [1, 2, 3, 4, 5, 6], morning: [480, 720], afternoon: [840, 1020], afternoonOff: [3, 6], roomId: null };
const total = (list: { startMinute: number; endMinute: number }[]) => list.reduce((s, p) => s + p.endMinute - p.startMinute, 0);

describe("génération de l'emploi du temps", () => {
  it("découpe les heures en séances", () => {
    expect(splitIntoSessions(300)).toEqual([120, 120, 60]);
    expect(splitIntoSessions(240)).toEqual([120, 120]);
    expect(splitIntoSessions(180)).toEqual([60, 60, 60]);
    expect(splitIntoSessions(90)).toEqual([60, 30]);
  });

  it("place toutes les heures sans chevauchement, une matière par jour si possible", () => {
    const needs = [
      { subjectId: "AR", teacherId: "t1", minutes: 600, weight: 3 },
      { subjectId: "MATH", teacherId: "t2", minutes: 300, weight: 2 },
      { subjectId: "FR", teacherId: "t3", minutes: 300, weight: 2 },
      { subjectId: "EN", teacherId: "t4", minutes: 90, weight: 1 },
      { subjectId: "SPORT", teacherId: null, minutes: 120, weight: 1 },
    ];
    const { placed, unplaced } = generateTimetable(needs, [], settings);
    expect(unplaced).toEqual([]);
    for (const n of needs) expect(total(placed.filter((p) => p.subjectId === n.subjectId))).toBe(n.minutes);
    for (const a of placed) for (const b of placed) if (a !== b) expect(overlaps(a, b)).toBe(false);
    // Pas de cours le mercredi et le samedi après-midi.
    expect(placed.some((p) => (p.dayOfWeek === 3 || p.dayOfWeek === 6) && p.startMinute >= 840)).toBe(false);
    // Les maths ne tombent jamais deux fois le même jour.
    const mathDays = placed.filter((p) => p.subjectId === "MATH").map((p) => p.dayOfWeek);
    expect(new Set(mathDays).size).toBe(mathDays.length);
  });

  it("respecte les cours des autres classes (enseignant et salle)", () => {
    const busy = [
      { dayOfWeek: 1, startMinute: 480, endMinute: 720, teacherId: "t1", roomId: null },
      { dayOfWeek: 2, startMinute: 480, endMinute: 600, teacherId: null, roomId: "r1" },
    ];
    const { placed } = generateTimetable(
      [{ subjectId: "AR", teacherId: "t1", minutes: 360, weight: 2 }, { subjectId: "MATH", teacherId: "t2", minutes: 240, weight: 2 }],
      busy,
      { ...settings, roomId: "r1" },
    );
    for (const p of placed) {
      if (p.teacherId === "t1") expect(overlaps(p, busy[0])).toBe(false);
      expect(overlaps(p, busy[1])).toBe(false);
    }
  });

  it("signale les heures qui ne rentrent pas", () => {
    const { unplaced } = generateTimetable([{ subjectId: "AR", teacherId: null, minutes: 1200, weight: 1 }], [], {
      ...settings,
      days: [1, 2],
      afternoon: null,
    });
    expect(unplaced[0].subjectId).toBe("AR");
    expect(unplaced[0].minutes).toBe(1200 - 2 * 240);
  });

  it("donne le même résultat pour les mêmes données, et une autre version sur demande", () => {
    const needs = [{ subjectId: "AR", teacherId: null, minutes: 120, weight: 1 }];
    expect(generateTimetable(needs, [], settings)).toEqual(generateTimetable(needs, [], settings));
    expect(generateTimetable(needs, [], { ...settings, variant: 1 }).placed[0].dayOfWeek).not.toBe(generateTimetable(needs, [], settings).placed[0].dayOfWeek);
  });
});
