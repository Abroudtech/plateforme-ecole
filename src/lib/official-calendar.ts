/**
 * Calendrier officiel de l'année scolaire en Tunisie (ministère de l'Éducation) :
 * rentrée, vacances, jours fériés et fin des cours. La direction l'ajoute au
 * calendrier de l'école en un clic.
 *
 * 2026-2027 : calendrier annoncé le 31 août 2026 (La Presse, Business News,
 * Tunisie Tribune). Les fêtes religieuses (Aïd el-Fitr, Aïd el-Idha, Ras el
 * Am el Hejri) dépendent de l'observation de la lune : le ministère les
 * annonce plus tard, la direction les ajoute à la main.
 */

export type OfficialDate = {
  kind: "HOLIDAY" | "EVENT";
  fr: string;
  ar: string;
  date: string;
  endDate?: string;
};

export const OFFICIAL_CALENDARS: Record<string, OfficialDate[]> = {
  "2026-2027": [
    { kind: "EVENT", fr: "Rentrée scolaire", ar: "العودة المدرسية", date: "2026-09-15" },
    { kind: "HOLIDAY", fr: "Fête de l'Évacuation", ar: "عيد الجلاء", date: "2026-10-15" },
    { kind: "HOLIDAY", fr: "Vacances de mi-trimestre", ar: "عطلة منتصف الثلاثي الأوّل", date: "2026-10-26", endDate: "2026-11-01" },
    { kind: "HOLIDAY", fr: "Vacances d'hiver", ar: "عطلة الشتاء", date: "2026-12-14", endDate: "2026-12-27" },
    { kind: "HOLIDAY", fr: "Fête de la Révolution", ar: "عيد الثورة", date: "2026-12-17" },
    { kind: "HOLIDAY", fr: "Jour de l'An", ar: "رأس السنة الميلادية", date: "2027-01-01" },
    { kind: "HOLIDAY", fr: "Vacances de mi-trimestre", ar: "عطلة منتصف الثلاثي الثاني", date: "2027-02-01", endDate: "2027-02-07" },
    { kind: "HOLIDAY", fr: "Vacances de printemps", ar: "عطلة الربيع", date: "2027-03-15", endDate: "2027-03-28" },
    { kind: "HOLIDAY", fr: "Fête de l'Indépendance", ar: "عيد الاستقلال", date: "2027-03-20" },
    { kind: "HOLIDAY", fr: "Journée des Martyrs", ar: "عيد الشهداء", date: "2027-04-09" },
    { kind: "HOLIDAY", fr: "Fête du Travail", ar: "عيد الشغل", date: "2027-05-01" },
    { kind: "EVENT", fr: "Fin des cours", ar: "نهاية الدروس", date: "2027-06-30" },
  ],
};

/** Titre bilingue, lisible par toutes les familles. */
export const officialTitle = (d: OfficialDate) => `${d.fr} · ${d.ar}`;

/** Calendrier officiel d'une année scolaire, d'après sa date de début (null s'il n'est pas connu). */
export function officialCalendarFor(startDate: Date | string): { label: string; dates: OfficialDate[] } | null {
  const y = Number(String(typeof startDate === "string" ? startDate : startDate.toISOString()).slice(0, 4));
  // Une année qui commence avant septembre est rattachée à l'année scolaire précédente.
  const month = Number(String(typeof startDate === "string" ? startDate : startDate.toISOString()).slice(5, 7));
  const first = month >= 7 ? y : y - 1;
  const label = `${first}-${first + 1}`;
  const dates = OFFICIAL_CALENDARS[label];
  return dates ? { label, dates } : null;
}
