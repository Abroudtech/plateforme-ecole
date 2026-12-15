/**
 * Complète l'école de démonstration (emploi du temps et bulletins d'Adam) sans
 * toucher aux comptes ni aux mots de passe. Lancé à chaque démarrage sur
 * Render : ne fait rien si l'école de démonstration n'existe pas ou est déjà
 * complète. Une erreur ici n'empêche jamais le site de démarrer.
 */
import { PrismaClient } from "@prisma/client";
import { completeAdamDemo, DEMO_SCHOOL_SLUG } from "../src/lib/setup/demo";

const db = new PrismaClient();

async function main() {
  const school = await db.school.findUnique({ where: { slug: DEMO_SCHOOL_SLUG } });
  if (!school) return;
  await completeAdamDemo(db, school.id);
  console.log("École de démonstration complétée.");
}

main()
  .catch((e) => console.error("Démo non complétée :", e instanceof Error ? e.message : e))
  .finally(() => db.$disconnect());
