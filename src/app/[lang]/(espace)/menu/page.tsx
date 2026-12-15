import Link from "next/link";
import { ChevronRight, FileSpreadsheet, LogOut, School, type LucideIcon } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { getDictionary, type Dictionary } from "@/i18n/dictionaries";
import { requireContext } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { navFor } from "@/lib/nav";
import { logout } from "@/app/actions/session";
import { NAV_ICONS } from "@/components/nav-icons";
import { UnreadBadge } from "@/components/app-nav";
import { PageHeader } from "@/components/ui";

type HelpKey = keyof Dictionary["menuGuide"]["help"];
type GroupKey = keyof Dictionary["menuGuide"]["groups"];

/** Chaque rubrique (dernier mot de l'adresse) : son explication et son thème. */
const GUIDE: Record<string, { help: HelpKey; group: GroupKey }> = {
  eleves: { help: "eleves", group: "school" },
  classes: { help: "classes", group: "school" },
  enseignants: { help: "enseignants", group: "school" },
  salles: { help: "salles", group: "school" },
  "emplois-du-temps": { help: "emploisDuTemps", group: "school" },
  calendrier: { help: "calendrier", group: "school" },
  examens: { help: "examens", group: "school" },
  absences: { help: "absences", group: "daily" },
  journal: { help: "journal", group: "daily" },
  devoirs: { help: "devoirs", group: "daily" },
  defis: { help: "defis", group: "daily" },
  jeux: { help: "jeux", group: "daily" },
  paiements: { help: "paiements", group: "money" },
  messages: { help: "messages", group: "family" },
  annonces: { help: "annonces", group: "family" },
  autorisations: { help: "autorisations", group: "family" },
  "site-vitrine": { help: "siteVitrine", group: "family" },
  atelier: { help: "atelier", group: "teach" },
  "espace-classe": { help: "espaceClasse", group: "teach" },
  parametres: { help: "parametres", group: "settings" },
  importer: { help: "importer", group: "settings" },
  "mon-compte": { help: "monCompte", group: "settings" },
};
const GROUP_ORDER: GroupKey[] = ["daily", "school", "money", "family", "teach", "settings"];

/** Page « Plus » du téléphone : toutes les rubriques, rangées par thème, avec une phrase d'explication. */
export default async function MenuPage({ params }: PageProps<"/[lang]/menu">) {
  const lang = (await params).lang as Locale;
  const dict = await getDictionary(lang);
  const ctx = await requireContext(lang);
  const items = navFor(ctx.roles, lang, dict).all.filter((i) => !i.href.endsWith("/tableau-de-bord"));
  const extra = [
    ...(can(ctx.roles, "staff.write") ? [{ href: `/${lang}/enseignants`, label: dict.nav.teachers, Icon: NAV_ICONS.teachers }, { href: `/${lang}/salles`, label: dict.rooms.title, Icon: School }] : []),
    ...(can(ctx.roles, "announcements.write") ? [{ href: `/${lang}/annonces`, label: dict.messages.announcements, Icon: NAV_ICONS.announcements }] : []),
    ...(can(ctx.roles, "dashboard.admin")
      ? [
          { href: `/${lang}/atelier`, label: dict.nav.workshop, Icon: NAV_ICONS.workshop },
          { href: `/${lang}/espace-classe`, label: dict.nav.classSpace, Icon: NAV_ICONS.classSpace },
        ]
      : []),
    ...(can(ctx.roles, "import.write") ? [{ href: `/${lang}/importer`, label: dict.importer.title, Icon: FileSpreadsheet }] : []),
  ];
  const seen = new Set<string>();
  const tiles = [...items.map((i) => ({ href: i.href, label: i.label, Icon: NAV_ICONS[i.icon] as LucideIcon })), ...extra].filter((x) => {
    if (seen.has(x.href)) return false;
    seen.add(x.href);
    return true;
  });
  const g = dict.menuGuide;
  const guideOf = (href: string) => GUIDE[href.split("/").at(-1) ?? ""];
  const groups = GROUP_ORDER.map((key) => ({ key, tiles: tiles.filter((x) => (guideOf(x.href)?.group ?? "settings") === key) })).filter((x) => x.tiles.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={dict.nav.menu} />
      <p className="-mt-3 text-sm text-slate-600">{g.intro}</p>
      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          <h2 className="text-sm font-bold tracking-wide text-slate-500 uppercase">{g.groups[group.key]}</h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {group.tiles.map(({ href, label, Icon }) => {
              const help = guideOf(href)?.help;
              return (
                <li key={href}>
                  <Link href={href} className="flex h-full items-center gap-3 rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-slate-200/80 hover:ring-gold-400">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-900">
                      <Icon size={20} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-tight [overflow-wrap:anywhere]">{label}</span>
                      {help && <span className="mt-0.5 block text-xs leading-snug text-slate-500">{g.help[help]}</span>}
                    </span>
                    {href.endsWith("/messages") && <UnreadBadge label={dict.director.unread} />}
                    <ChevronRight size={16} className="shrink-0 text-slate-400 rtl:rotate-180" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <form action={logout.bind(null, lang)}>
        <button className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white p-3.5 text-sm font-semibold text-red-700 ring-1 ring-slate-200">
          <LogOut size={18} className="rtl:rotate-180" aria-hidden /> {dict.nav.logout}
        </button>
      </form>
    </div>
  );
}
