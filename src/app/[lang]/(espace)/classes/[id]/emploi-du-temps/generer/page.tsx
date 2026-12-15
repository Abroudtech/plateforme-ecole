import Link from "next/link";
import { notFound } from "next/navigation";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { formLabels } from "@/i18n/form-labels";
import { t } from "@/i18n/format";
import { personName, pickName } from "@/i18n/localized";
import { requirePermission } from "@/lib/auth/context";
import { getClass } from "@/lib/data/classes";
import { listRooms, listTeachers, type TimetableRow } from "@/lib/data/timetable";
import { DEFAULTS, generatorDefaults, planTimetable, readPlan } from "@/lib/data/timetable-plan";
import { DAYS, formatDuration } from "@/lib/timetable";
import { ActionForm } from "@/components/action-form";
import { Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { WeekTimetable } from "@/components/week-timetable";
import { saveGeneratedTimetable } from "../../../../emplois-du-temps/actions";

/**
 * Génération automatique de l'emploi du temps d'une classe : on indique les
 * heures et l'enseignant de chaque matière, l'application propose une semaine
 * complète sans conflit, qu'on enregistre ou qu'on fait varier.
 */
export default async function GenerateTimetablePage({ params, searchParams }: PageProps<"/[lang]/classes/[id]/emploi-du-temps/generer">) {
  const { lang: rawLang, id } = await params;
  const sp = await searchParams;
  const lang = rawLang as Locale;
  const dict = await getDictionary(lang);
  const ctx = await requirePermission(lang, "timetable.write");
  const cls = await getClass(ctx.school.id, id);
  if (!cls) notFound();
  const tt = dict.timetable;
  const gen = dict.timetableGenerator;
  const clsName = lang === "ar" && cls.nameAr ? cls.nameAr : cls.name;

  const [defaults, teachers, rooms] = await Promise.all([generatorDefaults(cls), listTeachers(ctx.school.id), listRooms(ctx.school.id)]);
  const preview = sp.apercu === "1";
  const read = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const plan = preview ? await readPlan(cls, read) : null;
  const result = plan ? await planTimetable(cls, plan) : null;

  // Valeurs des champs : celles de l'aperçu, sinon les valeurs proposées.
  const value = (k: string, fallback: string) => (preview ? (read(k) ?? "") : fallback);
  const checked = (k: string, fallback: boolean) => (preview ? read(k) === "1" : fallback);

  // Paramètres à renvoyer tels quels pour l'enregistrement et pour « une autre version ».
  const query = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const nextVariant = new URLSearchParams(query);
  nextVariant.set("v", String(((Number(read("v")) || 0) + 1) % 6));

  const subjects = new Map(defaults.rows.map((r) => [r.subjectId, r.subject]));
  const teacherById = new Map(teachers.map((x) => [x.id, x]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const previewRows: TimetableRow[] =
    result?.placed.map((p, i) => ({
      ...p,
      id: `apercu-${i}`,
      schoolId: ctx.school.id,
      classGroupId: cls.id,
      subject: subjects.get(p.subjectId)!,
      teacher: p.teacherId ? (teacherById.get(p.teacherId) ?? null) : null,
      room: p.roomId ? (roomById.get(p.roomId) ?? null) : null,
      classGroup: cls,
    })) ?? [];
  const totalHours = plan ? plan.needs.reduce((s, n) => s + n.hours, 0) : 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={gen.title} subtitle={clsName} back={{ href: `/${lang}/classes/${cls.id}/emploi-du-temps`, label: tt.title }} />
      <p className="text-sm text-slate-600">{gen.intro}</p>

      <form method="get" className="flex flex-col gap-4">
        <input type="hidden" name="apercu" value="1" />
        <Card title={gen.subjects}>
          {defaults.rows.length === 0 ? (
            <p className="text-sm text-slate-600">{dict.grades.noCurriculum}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th className="py-2 text-start font-medium">{tt.subject}</th>
                    <th className="px-2 py-2 text-start font-medium">{gen.hoursPerWeek}</th>
                    <th className="py-2 text-start font-medium">{tt.teacher}</th>
                  </tr>
                </thead>
                <tbody>
                  {defaults.rows.map((r) => (
                    <tr key={r.subjectId} className="border-t border-slate-100">
                      <td className="py-1.5 pe-2 font-medium">{pickName(r.subject, lang)}</td>
                      <td className="w-28 px-2 py-1.5">
                        <Input
                          name={`h_${r.subjectId}`}
                          inputMode="decimal"
                          dir="ltr"
                          aria-label={`${gen.hoursPerWeek} ${pickName(r.subject, lang)}`}
                          defaultValue={value(`h_${r.subjectId}`, r.hours ? String(r.hours) : "")}
                        />
                      </td>
                      <td className="py-1.5">
                        <Select name={`t_${r.subjectId}`} defaultValue={value(`t_${r.subjectId}`, r.teacherId)} aria-label={`${tt.teacher} ${pickName(r.subject, lang)}`}>
                          <option value="">{tt.none}</option>
                          {teachers.filter((x) => x.isActive).map((x) => (
                            <option key={x.id} value={x.id}>{personName(x, lang)}</option>
                          ))}
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">{gen.hoursHint}</p>
        </Card>

        <Card title={gen.schedule}>
          <div className="flex flex-col gap-4">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">{gen.days}</legend>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => (
                  <label key={d} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
                    <input type="checkbox" name={`d${d}`} value="1" defaultChecked={checked(`d${d}`, defaults.days.includes(d))} className="h-4 w-4" />
                    {tt.days[String(d) as keyof typeof tt.days]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Field label={gen.morningStart}><Input name="ms" type="time" step={300} defaultValue={value("ms", DEFAULTS.ms)} /></Field>
              <Field label={gen.morningEnd}><Input name="me" type="time" step={300} defaultValue={value("me", DEFAULTS.me)} /></Field>
              <Field label={gen.afternoonStart}><Input name="as" type="time" step={300} defaultValue={value("as", DEFAULTS.as)} /></Field>
              <Field label={gen.afternoonEnd}><Input name="ae" type="time" step={300} defaultValue={value("ae", DEFAULTS.ae)} /></Field>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">{gen.afternoonOff}</legend>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => (
                  <label key={d} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
                    <input type="checkbox" name={`off${d}`} value="1" defaultChecked={checked(`off${d}`, d === 6)} className="h-4 w-4" />
                    {tt.days[String(d) as keyof typeof tt.days]}
                  </label>
                ))}
              </div>
            </fieldset>
            {rooms.length > 0 && (
              <Field label={gen.room}>
                <Select name="salle" defaultValue={value("salle", defaults.roomId)}>
                  <option value="">{tt.none}</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </Select>
              </Field>
            )}
            {read("v") && <input type="hidden" name="v" value={read("v")!} />}
          </div>
        </Card>
        <Button type="submit" className="self-start">{preview ? gen.update : gen.propose}</Button>
      </form>

      {preview && !plan && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{dict.formErrors.timeInvalid}</p>}

      {result && plan && (
        <section className="flex flex-col gap-3" aria-labelledby="proposition">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="proposition" className="text-lg font-bold text-blue-900">{gen.proposal}</h2>
            <Link href={`?${nextVariant}`} className="text-sm font-medium text-blue-700 underline">{gen.another}</Link>
          </div>
          {result.unplaced.length === 0 ? (
            <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              {t(gen.allPlaced, { hours: formatDuration(totalHours, tt) })}
            </p>
          ) : (
            <div role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
              <p className="font-medium">{gen.notPlaced}</p>
              <ul className="ms-4 list-disc">
                {result.unplaced.map((u) => (
                  <li key={u.subjectId}>{pickName(subjects.get(u.subjectId)!, lang)} : {formatDuration(u.minutes / 60, tt)}</li>
                ))}
              </ul>
              <p className="mt-1">{gen.notPlacedHint}</p>
            </div>
          )}
          <WeekTimetable entries={previewRows} dict={dict} lang={lang} show="teacher" />
          {previewRows.length > 0 && (
            <Card>
              <p className="mb-3 text-sm text-slate-600">{gen.saveHint}</p>
              <ActionForm
                action={saveGeneratedTimetable.bind(null, lang, cls.id)}
                labels={formLabels(dict, gen.save)}
                confirm={gen.confirmReplace}
              >
                {[...query].map(([k, v]) => (
                  <input key={k} type="hidden" name={k} value={v} />
                ))}
              </ActionForm>
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
