"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { identifierWhere } from "@/lib/auth/identifier";
import { isLocale } from "@/i18n/config";

export type LoginState = { error?: "invalid" | "missingFields" | "noAccess" | "tooMany" } | undefined;

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
/**
 * Par adresse IP, la limite est plus large : toute une école peut se connecter
 * depuis le même réseau (Wi-Fi de l'école, opérateur mobile).
 */
const MAX_IP_FAILURES = 50;

/** Adresse de l'appareil, donnée par l'hébergeur (Render) dans X-Forwarded-For. */
function clientIp(h: Headers): string | null {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim();
  return ip ? ip.slice(0, 64) : null;
}

const schema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

// Empreinte factice : on vérifie quand même un mot de passe quand le compte
// n'existe pas, pour ne pas révéler (par le temps de réponse) qu'il n'existe pas.
const DUMMY_HASH = "$2b$12$ekw20eGheWBemN/WM1zaAuUsIk2T/5.XnWChQkxHVHXeftFXsYt6C";

export async function login(lang: string, _prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "missingFields" };

  const { identifier, password } = parsed.data;
  // E-mail, identifiant élève (« prenom.matricule ») ou téléphone.
  const where = identifierWhere(identifier);

  // Trop d'échecs récents pour cet identifiant : on bloque 15 minutes.
  const key = Object.values(where)[0] ?? identifier;
  const failures = await db.loginAttempt.count({
    where: { identifier: key, success: false, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
  });
  if (failures >= MAX_FAILURES) return { error: "tooMany" };
  // Même appareil qui essaie beaucoup d'identifiants différents : bloqué aussi.
  const ip = clientIp(await headers());
  const ipKey = ip ? `ip:${ip}` : null;
  if (ipKey) {
    const ipFailures = await db.loginAttempt.count({
      where: { identifier: ipKey, success: false, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
    });
    if (ipFailures >= MAX_IP_FAILURES) return { error: "tooMany" };
  }

  const user = await db.user.findUnique({
    where,
    include: { memberships: { where: { isActive: true, school: { isActive: true } } } },
  });

  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.isActive) {
    await db.loginAttempt.createMany({
      data: [{ identifier: key, success: false }, ...(ipKey ? [{ identifier: ipKey, success: false }] : [])],
    });
    return { error: "invalid" };
  }
  await db.loginAttempt.deleteMany({ where: { identifier: key } });
  if (user.memberships.length === 0 && !user.isPlatformAdmin) return { error: "noAccess" };

  await createSession(user.id, user.memberships[0]?.schoolId ?? null, (await headers()).get("user-agent"));
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  // La langue préférée du compte prend le relais si l'adresse n'en a pas.
  const target = isLocale(lang) ? lang : user.preferredLocale;
  // Équipe de la plateforme sans école : directement à l'espace plateforme.
  redirect(user.memberships.length === 0 ? `/${target}/plateforme` : `/${target}/tableau-de-bord`);
}
