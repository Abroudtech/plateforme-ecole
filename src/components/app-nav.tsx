"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { NAV_ICONS } from "./nav-icons";

export type { NavItem } from "./nav-icons";
import type { NavItem } from "./nav-icons";

/** Nombre de messages non lus, partagé par le menu du haut, la barre du bas et la page « Plus ». */
const UnreadContext = createContext(0);

/**
 * Garde le compteur à jour : valeur calculée par le serveur au chargement,
 * puis relue à chaque changement de page (ouvrir une conversation fait baisser
 * le compteur) et quand on revient sur l'application.
 */
export function UnreadProvider({ initial, children }: { initial: number; children: ReactNode }) {
  const [count, setCount] = useState(initial);
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    const refresh = () =>
      fetch("/api/messages/non-lus", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { count?: number } | null) => {
          if (typeof d?.count === "number") setCount(d.count);
        })
        .catch(() => {});
    if (first.current) first.current = false;
    else refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [pathname]);

  return <UnreadContext.Provider value={count}>{children}</UnreadContext.Provider>;
}

/** Pastille rouge avec le nombre (rien si zéro). `label` est lu par les lecteurs d'écran. */
export function UnreadBadge({ label, className = "" }: { label: string; className?: string }) {
  const count = useContext(UnreadContext);
  if (count <= 0) return null;
  return (
    <span
      role="status"
      aria-label={`${label} : ${count}`}
      className={`inline-grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white tabular-nums ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Menu horizontal de l'en-tête (ordinateur et tablette). */
export function TopNav({ items, unreadLabel }: { items: NavItem[]; unreadLabel: string }) {
  const pathname = usePathname();
  return (
    <nav className="mx-auto hidden max-w-6xl flex-wrap gap-1 px-4 pb-3 text-sm font-medium md:flex">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = NAV_ICONS[item.icon];
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 transition ${
              active ? "bg-gold-500 text-blue-900" : "text-white/80 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon size={16} aria-hidden />
            {item.label}
            {item.icon === "messages" && <UnreadBadge label={unreadLabel} />}
          </Link>
        );
      })}
    </nav>
  );
}

/** Barre d'onglets en bas de l'écran, comme une application (téléphone). */
export function BottomNav({ items, unreadLabel }: { items: NavItem[]; unreadLabel: string }) {
  const pathname = usePathname();
  // Si la messagerie n'a pas son onglet, la pastille va sur « Plus », où elle se trouve.
  const badgeOn = items.some((i) => i.icon === "messages") ? "messages" : "more";
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden">
      <ul className="mx-auto flex max-w-lg justify-around">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = NAV_ICONS[item.icon];
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 px-1 pt-2 pb-2.5 text-[11px] ${active ? "font-bold text-blue-900" : "font-medium text-slate-500"}`}
              >
                <span className={`relative grid h-7 w-12 place-items-center rounded-full ${active ? "bg-gold-100" : ""}`}>
                  <Icon size={21} strokeWidth={active ? 2.3 : 1.9} aria-hidden />
                  {item.icon === badgeOn && <UnreadBadge label={unreadLabel} className="absolute -top-1 end-0.5 ring-2 ring-white" />}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
