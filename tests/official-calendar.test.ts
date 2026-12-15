import { describe, expect, it } from "vitest";
import { OFFICIAL_CALENDARS, officialCalendarFor, officialTitle } from "@/lib/official-calendar";

describe("calendrier officiel", () => {
  it("retrouve l'année scolaire d'après sa date de début", () => {
    expect(officialCalendarFor("2026-09-15")?.label).toBe("2026-2027");
    expect(officialCalendarFor(new Date("2026-09-01T00:00:00Z"))?.label).toBe("2026-2027");
    expect(officialCalendarFor("2027-01-10")?.label).toBe("2026-2027");
    expect(officialCalendarFor("2031-09-15")).toBeNull();
  });
  it("dates valides, fin après début, titres bilingues uniques", () => {
    for (const dates of Object.values(OFFICIAL_CALENDARS)) {
      for (const d of dates) {
        expect(Number.isNaN(Date.parse(d.date))).toBe(false);
        if (d.endDate) expect(d.endDate >= d.date).toBe(true);
        expect(officialTitle(d)).toContain(" · ");
      }
      expect(new Set(dates.map((d) => `${d.date}|${officialTitle(d)}`)).size).toBe(dates.length);
    }
  });
});
