import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { DEMO_SCHOOL_SLUG } from "@/lib/setup/demo";
import { hashPassword } from "./password";

export type DeleteAccountRefusal = "demoAccount" | "lastAdmin" | "platformAdmin";

/**
 * Pourquoi un compte ne peut pas être supprimé par son titulaire (ou null s'il le peut).
 * - Comptes de l'école de démonstration : partagés avec les testeurs d'Apple et de Google.
 * - Dernier compte direction actif d'une école : l'école ne pourrait plus être gérée.
 * - Équipe de la plateforme : jamais depuis l'application.
 */
export async function deletionRefusal(userId: string): Promise<DeleteAccountRefusal | null> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    include: { memberships: { where: { isActive: true }, include: { school: { select: { slug: true } } } } },
  });
  if (user.isPlatformAdmin) return "platformAdmin";
  if (user.memberships.some((m) => m.school.slug === DEMO_SCHOOL_SLUG)) return "demoAccount";
  for (const m of user.memberships.filter((x) => x.role === "ADMIN")) {
    const others = await db.membership.count({
      where: { schoolId: m.schoolId, role: "ADMIN", isActive: true, userId: { not: userId }, user: { isActive: true } },
    });
    if (others === 0) return "lastAdmin";
  }
  return null;
}

/**
 * Suppression du compte par son titulaire (exigée par l'App Store et le Play Store).
 *
 * Supprimé tout de suite : l'identifiant de connexion (e-mail, téléphone,
 * identifiant élève), le mot de passe, le nom du compte, les sessions, les
 * notifications et les demandes de mot de passe. Le compte ne peut plus servir.
 *
 * Gardé par l'école : la fiche de l'élève, du parent ou de l'enseignant
 * (dossier scolaire, notes, absences, paiements, messages échangés). L'école
 * peut recréer un accès plus tard depuis la fiche, comme pour un nouveau compte.
 */
export async function deleteOwnAccount(userId: string) {
  // Mot de passe impossible à deviner : même réactivé, le compte resterait fermé.
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  await db.$transaction([
    db.session.deleteMany({ where: { userId } }),
    db.pushSubscription.deleteMany({ where: { userId } }),
    db.passwordReset.deleteMany({ where: { userId } }),
    db.membership.updateMany({ where: { userId }, data: { isActive: false } }),
    db.guardian.updateMany({ where: { userId }, data: { userId: null } }),
    db.student.updateMany({ where: { userId }, data: { userId: null } }),
    db.teacher.updateMany({ where: { userId }, data: { userId: null } }),
    db.user.update({
      where: { id: userId },
      data: {
        email: null,
        phone: null,
        username: null,
        passwordHash,
        firstName: "Compte supprimé",
        lastName: "",
        firstNameAr: "حساب محذوف",
        lastNameAr: "",
        isActive: false,
        lastLoginAt: null,
      },
    }),
  ]);
}
