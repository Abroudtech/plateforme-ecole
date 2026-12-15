import { notFound } from "next/navigation";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { t } from "@/i18n/format";
import { className, personName } from "@/i18n/localized";
import { requirePermission } from "@/lib/auth/context";
import { hasClassAccess } from "@/lib/auth/scope";
import { challengeQuestionsSchema } from "@/lib/challenges";
import { db } from "@/lib/db";
import { managedClasses } from "@/lib/data/class-space";
import { formLabels } from "@/i18n/form-labels";
import { ActionForm } from "@/components/action-form";
import { copyChallenge } from "../../actions";
import { Card, PageHeader } from "@/components/ui";
import { LiveLaunch } from "@/components/live-launch";

/** Résultats d'un défi pour l'enseignant : qui a répondu, et les questions difficiles. */
export default async function ChallengeResultsPage({ params }: PageProps<"/[lang]/espace-classe/defis/[id]">) {
  const { lang: rawLang, id } = await params;
  const lang = rawLang as Locale;
  const dict = await getDictionary(lang);
  const ctx = await requirePermission(lang, "classSpace.manage");
  const cs = dict.classSpace;
  const c = await db.challenge.findFirst({
    where: { id, schoolId: ctx.school.id },
    include: { classGroup: true, attempts: { include: { student: true } } },
  });
  if (!c || !(await hasClassAccess(ctx, c.classGroupId))) notFound();
  const questions = challengeQuestionsSchema.parse(c.questions);
  const enrolled = await db.enrollment.findMany({
    where: { classGroupId: c.classGroupId, status: "ACTIVE" },
    include: { student: true },
    orderBy: { student: { lastName: "asc" } },
  });
  const byStudent = new Map(c.attempts.map((a) => [a.studentId, a]));
  const success = questions.map((q, i) => {
    const n = c.attempts.filter((a) => (a.answers as (number | null)[])[i] === q.answer).length;
    return c.attempts.length ? n / c.attempts.length : null;
  });
  // Mauvaise réponse la plus choisie : souvent une erreur à reprendre en classe.
  const commonMistake = questions.map((q, i) => {
    const counts = new Map<number, number>();
    for (const a of c.attempts) {
      const v = (a.answers as (number | null)[])[i];
      if (v != null && v !== q.answer) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const [choice, n] = [...counts].sort((x, y) => y[1] - x[1])[0] ?? [];
    return choice != null && n! >= 2 ? { text: q.choices[choice], n: n! } : null;
  });
  const toHelp = c.attempts.filter((a) => a.score / a.maxScore < 0.5);
  const otherClasses = (await managedClasses(ctx)).filter((x) => x.id !== c.classGroupId);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={c.title}
        subtitle={`${className(c.classGroup, lang)} · ${t(cs.answered, { count: c.attempts.length, total: enrolled.length })}`}
        back={{ href: `/${lang}/espace-classe?classe=${c.classGroupId}&onglet=defis`, label: dict.nav.classSpace }}
      />
      <LiveLaunch lang={lang} challengeId={c.id} dict={dict} />
      {toHelp.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="font-semibold">{cs.toHelp}</span> {toHelp.map((a) => personName(a.student, lang)).join(", ")}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title={cs.results}>
          <ul className="flex flex-col gap-1.5">
            {enrolled.map((e) => {
              const a = byStudent.get(e.studentId);
              return (
                <li key={e.studentId} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-medium">{personName(e.student, lang)}</span>
                  {a ? (
                    <span className={`font-bold tabular-nums ${a.score / a.maxScore >= 0.5 ? "text-emerald-700" : "text-red-700"}`}>
                      <bdi dir="ltr">{a.score} / {a.maxScore}</bdi>
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">{cs.notAnswered}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title={cs.questions}>
          <ol className="flex flex-col gap-3">
            {questions.map((q, i) => (
              <li key={i} className="rounded-xl bg-slate-50 p-3 text-sm">
                <p className="font-semibold" dir="auto">{i + 1}. {q.q}</p>
                <p className="mt-1 text-emerald-800" dir="auto">✓ {q.choices[q.answer]}</p>
                {commonMistake[i] && (
                  <p className="mt-1 text-xs text-red-700" dir="auto">
                    ✗ {t(cs.commonMistake, { answer: commonMistake[i]!.text, count: commonMistake[i]!.n })}
                  </p>
                )}
                {success[i] != null && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-blue-900" style={{ width: `${Math.round(success[i]! * 100)}%` }} />
                    </div>
                    <span className="w-10 text-end text-xs tabular-nums"><bdi dir="ltr">{Math.round(success[i]! * 100)}%</bdi></span>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </Card>
      </div>
      {otherClasses.length > 0 && (
        <Card title={cs.copyTitle}>
          <p className="mb-3 text-sm text-slate-600">{cs.copyHint}</p>
          <ActionForm action={copyChallenge.bind(null, lang, c.id)} labels={{ ...formLabels(dict, cs.copy), saved: cs.copied }}>
            <div className="flex flex-wrap gap-2">
              {otherClasses.map((x) => (
                <label key={x.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
                  <input type="checkbox" name="classIds" value={x.id} className="h-4 w-4" />
                  {className(x, lang)}
                </label>
              ))}
            </div>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
