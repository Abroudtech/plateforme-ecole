"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/action-form";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { generateTempPassword } from "@/lib/auth/temp-password";
import { getCurrentYear } from "@/lib/data/school";
import { parseISODate } from "@/lib/dates";
import { parseForm, runAction } from "@/lib/actions";
import { FormError, optionalText, requiredText } from "@/lib/forms";
import { normalizePhone } from "@/lib/phone";
import { findConflicts, formatTime, parseTime } from "@/lib/timetable";
import { planTimetable, readPlan } from "@/lib/data/timetable-plan";

// ---------------------------------------------------------------------------
// Enseignants
// ---------------------------------------------------------------------------

const teacherSchema = z.object({
  firstName: requiredText,
  lastName: requiredText,
  firstNameAr: optionalText,
  lastNameAr: optionalText,
  phone: optionalText,
  email: optionalText,
  gender: z.enum(["MALE", "FEMALE"]).optional().or(z.literal("")).transform((v) => v || null),
  cin: optionalText,
  hiredOn: z.string().optional().transform((v) => v || null),
});

export async function saveTeacher(lang: string, teacherId: string | null, _prev: FormState, formData: FormData) {
  return runAction(lang, "staff.write", async (ctx) => {
    const data = parseForm(teacherSchema, formData);
    const phone = data.phone ? normalizePhone(data.phone) : null;
    if (data.phone && !phone) throw new FormError("phoneInvalid");
    const hiredOn = data.hiredOn ? parseISODate(data.hiredOn) : null;
    if (data.hiredOn && !hiredOn) throw new FormError("dateInvalid");
    const fields = { ...data, phone, email: data.email?.toLowerCase() ?? null, hiredOn };
    if (teacherId) {
      const t = await db.teacher.findFirst({ where: { id: teacherId, schoolId: ctx.school.id } });
      if (!t) throw new FormError("notFound");
      await db.teacher.update({ where: { id: t.id }, data: fields });
    } else {
      await db.teacher.create({ data: { ...fields, schoolId: ctx.school.id } });
    }
    refresh();
  });
}

export async function setTeacherActive(lang: string, teacherId: string, active: boolean, _prev: FormState, _fd: FormData) {
  return runAction(lang, "staff.write", async (ctx) => {
    await db.teacher.updateMany({ where: { id: teacherId, schoolId: ctx.school.id }, data: { isActive: active } });
    refresh();
  });
}

/**
 * Crée (ou réinitialise) le compte de connexion d'un enseignant. Un même
 * compte peut aussi être parent d'élève dans l'école ; on refuse seulement
 * les comptes de direction, pour ne jamais toucher à leur mot de passe.
 */
export async function createTeacherAccess(lang: string, teacherId: string, _prev: FormState, _fd: FormData) {
  return runAction(lang, "staff.write", async (ctx) => {
    const schoolId = ctx.school.id;
    const teacher = await db.teacher.findFirst({ where: { id: teacherId, schoolId } });
    if (!teacher) throw new FormError("notFound");
    if (!teacher.phone && !teacher.email) throw new FormError("contactRequired");

    const or = [teacher.phone ? { phone: teacher.phone } : null, teacher.email ? { email: teacher.email } : null].filter(
      (x) => x !== null,
    );
    const user =
      (teacher.userId && (await db.user.findUnique({ where: { id: teacher.userId }, include: { memberships: true } }))) ||
      (await db.user.findFirst({ where: { OR: or }, include: { memberships: true } }));

    if (user && (user.isPlatformAdmin || user.memberships.some((m) => m.role !== "PARENT" && m.role !== "TEACHER"))) {
      throw new FormError("accountConflict");
    }
    if (user) {
      const other = await db.teacher.findFirst({ where: { schoolId, userId: user.id, NOT: { id: teacher.id } } });
      if (other) throw new FormError("accountConflict");
    }

    // Compte déjà utilisé dans un autre établissement : on le relie à l'école
    // sans changer son mot de passe (sinon une école pourrait prendre la main
    // sur un compte qui ne lui appartient pas).
    if (user && user.memberships.some((m) => m.isActive && m.schoolId !== schoolId)) {
      await db.$transaction([
        db.teacher.update({ where: { id: teacher.id }, data: { userId: user.id } }),
        db.membership.upsert({
          where: { userId_schoolId_role: { userId: user.id, schoolId, role: "TEACHER" } },
          update: { isActive: true },
          create: { userId: user.id, schoolId, role: "TEACHER" },
        }),
      ]);
      return { ok: true, notice: "accountLinked" };
    }

    const password = generateTempPassword();
    const passwordHash = await hashPassword(password);

    await db.$transaction(async (tx) => {
      const account = user
        ? await tx.user.update({ where: { id: user.id }, data: { passwordHash, isActive: true } })
        : await tx.user.create({
            data: {
              phone: teacher.phone,
              email: teacher.email,
              passwordHash,
              firstName: teacher.firstName,
              lastName: teacher.lastName,
              firstNameAr: teacher.firstNameAr,
              lastNameAr: teacher.lastNameAr,
              preferredLocale: ctx.school.defaultLocale,
            },
          });
      if (user) await tx.session.deleteMany({ where: { userId: account.id } });
      await tx.teacher.update({ where: { id: teacher.id }, data: { userId: account.id } });
      await tx.membership.upsert({
        where: { userId_schoolId_role: { userId: account.id, schoolId, role: "TEACHER" } },
        update: { isActive: true },
        create: { userId: account.id, schoolId, role: "TEACHER" },
      });
    });

    return {
      ok: true,
      credentials: { login: teacher.phone ? teacher.phone.replace(/^\+216/, "") : teacher.email!, password },
    };
  });
}

/** Classes confiées à un enseignant (en plus de celles de son emploi du temps). */
export async function saveTeacherClasses(lang: string, teacherId: string, _prev: FormState, formData: FormData) {
  return runAction(lang, "staff.write", async (ctx) => {
    const schoolId = ctx.school.id;
    const teacher = await db.teacher.findFirst({ where: { id: teacherId, schoolId } });
    if (!teacher) throw new FormError("notFound");
    const year = await getCurrentYear(schoolId);
    const wanted = formData.getAll("classIds").map(String);
    const valid = await db.classGroup.findMany({
      where: { schoolId, id: { in: wanted }, academicYearId: year?.id ?? "__aucune__" },
      select: { id: true },
    });
    await db.$transaction([
      db.teacherAssignment.deleteMany({
        where: { teacherId, schoolId, classGroup: { academicYearId: year?.id ?? "__aucune__" } },
      }),
      db.teacherAssignment.createMany({
        data: valid.map((c) => ({ schoolId, teacherId, classGroupId: c.id })),
        skipDuplicates: true,
      }),
    ]);
    refresh();
  });
}

// ---------------------------------------------------------------------------
// Salles
// ---------------------------------------------------------------------------

export async function addRoom(lang: string, _prev: FormState, formData: FormData) {
  return runAction(
    lang,
    "staff.write",
    async (ctx) => {
      const { name, capacity } = parseForm(
        z.object({
          name: requiredText.max(40),
          capacity: z.string().optional().transform((v) => (v ? Number(v) : null)).pipe(z.number().int().min(1).max(500).nullable()),
        }),
        formData,
      );
      await db.room.create({ data: { schoolId: ctx.school.id, name, capacity } });
      refresh();
    },
    "duplicateRoom",
  );
}

export async function deleteRoom(lang: string, roomId: string, _prev: FormState, _fd: FormData) {
  return runAction(lang, "staff.write", async (ctx) => {
    await db.room.deleteMany({ where: { id: roomId, schoolId: ctx.school.id } });
    refresh();
  });
}

// ---------------------------------------------------------------------------
// Cours de l'emploi du temps
// ---------------------------------------------------------------------------

export async function addTimetableEntry(lang: string, classId: string, _prev: FormState, formData: FormData) {
  return runAction(lang, "timetable.write", async (ctx, l) => {
    const schoolId = ctx.school.id;
    const cls = await db.classGroup.findFirst({ where: { id: classId, schoolId } });
    if (!cls) throw new FormError("notFound");

    const dayOfWeek = Number(formData.get("dayOfWeek"));
    const startMinute = parseTime(String(formData.get("start") ?? ""));
    const endMinute = parseTime(String(formData.get("end") ?? ""));
    if (!(dayOfWeek >= 1 && dayOfWeek <= 6)) throw new FormError("invalid");
    if (startMinute === null || endMinute === null || endMinute <= startMinute) throw new FormError("timeInvalid");

    // Matière au programme de la classe ; enseignant et salle de cette école.
    const subjectId = String(formData.get("subjectId") ?? "");
    const taught = await db.curriculumSubject.findFirst({
      where: { schoolId, gradeLevelId: cls.gradeLevelId, trackId: cls.trackId, subjectId },
    });
    if (!taught) throw new FormError("invalid");
    const teacherId = String(formData.get("teacherId") ?? "") || null;
    const roomId = String(formData.get("roomId") ?? "") || null;
    if (teacherId && !(await db.teacher.findFirst({ where: { id: teacherId, schoolId } }))) throw new FormError("invalid");
    if (roomId && !(await db.room.findFirst({ where: { id: roomId, schoolId } }))) throw new FormError("invalid");

    const entry = { classGroupId: cls.id, subjectId, teacherId, roomId, dayOfWeek, startMinute, endMinute };

    // Conflits avec les cours de l'année (même classe, même enseignant, même salle).
    const existing = await db.timetableEntry.findMany({
      where: { schoolId, dayOfWeek, classGroup: { academicYearId: cls.academicYearId } },
      include: { classGroup: true },
    });
    const conflict = findConflicts(entry, existing)[0];
    if (conflict) {
      const c = conflict.with;
      const detail = `${l === "ar" && c.classGroup.nameAr ? c.classGroup.nameAr : c.classGroup.name}, ${formatTime(c.startMinute)}–${formatTime(c.endMinute)}`;
      const key = { class: "conflictClass", teacher: "conflictTeacher", room: "conflictRoom" }[conflict.kind];
      throw new FormError(key, { detail });
    }

    await db.timetableEntry.create({ data: { ...entry, schoolId } });
    refresh();
  });
}

export async function deleteTimetableEntry(lang: string, entryId: string, _prev: FormState, _fd: FormData) {
  return runAction(lang, "timetable.write", async (ctx) => {
    await db.timetableEntry.deleteMany({ where: { id: entryId, schoolId: ctx.school.id } });
    refresh();
  });
}

/**
 * Enregistre l'emploi du temps proposé par la génération automatique : il
 * remplace celui de la classe. Les heures saisies deviennent les heures
 * prévues du niveau, et les enseignants choisis sont rattachés à la classe.
 */
export async function saveGeneratedTimetable(lang: string, classId: string, _prev: FormState, formData: FormData) {
  let done = false;
  const state = await runAction(lang, "timetable.write", async (ctx) => {
    const schoolId = ctx.school.id;
    const cls = await db.classGroup.findFirst({ where: { id: classId, schoolId } });
    if (!cls) throw new FormError("notFound");
    const plan = await readPlan(cls, (k) => {
      const v = formData.get(k);
      return v === null ? null : String(v);
    });
    if (!plan) throw new FormError("timeInvalid");
    const { placed } = await planTimetable(cls, plan);
    if (placed.length === 0) throw new FormError("timetableEmpty");

    await db.$transaction(async (tx) => {
      await tx.timetableEntry.deleteMany({ where: { schoolId, classGroupId: cls.id } });
      await tx.timetableEntry.createMany({ data: placed.map((p) => ({ ...p, schoolId, classGroupId: cls.id })) });
      for (const n of plan.needs) {
        await tx.curriculumSubject.updateMany({
          where: { schoolId, gradeLevelId: cls.gradeLevelId, trackId: cls.trackId, subjectId: n.subjectId },
          data: { hoursPerWeek: n.hours > 0 ? n.hours : null },
        });
      }
      const teacherIds = [...new Set(placed.map((p) => p.teacherId).filter((x): x is string => !!x))];
      await tx.teacherAssignment.createMany({
        data: teacherIds.map((teacherId) => ({ schoolId, teacherId, classGroupId: cls.id })),
        skipDuplicates: true,
      });
    });
    done = true;
  });
  if (done) redirect(`/${lang}/classes/${classId}/emploi-du-temps?genere=1`);
  return state;
}
