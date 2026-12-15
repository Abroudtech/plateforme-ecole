"use client";

import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { round2, stats, subjectAverageByKind } from "@/lib/grades/compute";

export type GridColumn = { kind: string; label: string; weight: number; max: number };
export type GridRow = { id: string; name: string };

type Labels = {
  student: string;
  average: string;
  classAverage: string;
  highest: string;
  lowest: string;
  filled: string;
  unsaved: string;
  outOfRange: string;
  keysHint: string;
};

const ABSENT = ["abs", "a", "غ"];

/** Lecture d'une case : nombre, absent, vide ou invalide. */
export function readCell(raw: string, max: number): { score: number | null; absent: boolean; invalid: boolean } {
  const text = raw.trim().toLowerCase();
  if (!text) return { score: null, absent: false, invalid: false };
  if (ABSENT.includes(text)) return { score: null, absent: true, invalid: false };
  const n = Number(text.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > max) return { score: null, absent: false, invalid: true };
  return { score: n, absent: false, invalid: false };
}

/**
 * Cases de la grille de notes, comme dans un tableur : Entrée ou ↓ passe à
 * l'élève suivant, ↑ revient au précédent, coller une colonne venue d'Excel
 * remplit les élèves suivants. La moyenne de chaque élève et les statistiques
 * de la classe se mettent à jour pendant la saisie.
 */
export function GradeGridInputs({
  columns,
  rows,
  initial,
  disabled,
  labels,
}: {
  columns: GridColumn[];
  rows: GridRow[];
  initial: Record<string, string>;
  disabled: boolean;
  labels: Labels;
}) {
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [dirty, setDirty] = useState(false);
  const refs = useRef(new Map<string, HTMLInputElement>());
  const key = (kind: string, studentId: string) => `g_${kind}_${studentId}`;

  // Après l'enregistrement, la page renvoie les nouvelles valeurs : on repart d'elles.
  const initialJson = JSON.stringify(initial);
  const [seen, setSeen] = useState(initialJson);
  if (seen !== initialJson) {
    setSeen(initialJson);
    setValues(initial);
    setDirty(false);
  }

  // Le formulaire est envoyé : les modifications partent à l'enregistrement.
  const tableRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = tableRef.current?.closest("form");
    if (!form) return;
    const done = () => setDirty(false);
    form.addEventListener("submit", done);
    return () => form.removeEventListener("submit", done);
  }, []);

  // Prévenir avant de quitter la page avec des notes non enregistrées.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const weights = useMemo(() => Object.fromEntries(columns.map((c) => [c.kind, c.weight])), [columns]);

  const averages = useMemo(
    () =>
      new Map(
        rows.map((r) => {
          const scores = columns.map((c) => {
            const cell = readCell(values[key(c.kind, r.id)] ?? "", c.max);
            return { score: cell.invalid ? null : cell.score, absent: cell.absent, maxScore: c.max, weight: 1, kind: c.kind };
          });
          return [r.id, subjectAverageByKind(scores, weights)] as const;
        }),
      ),
    [rows, columns, values, weights],
  );

  const columnStats = columns.map((c) => {
    const nums = rows.map((r) => readCell(values[key(c.kind, r.id)] ?? "", c.max)).map((x) => (x.invalid ? null : x.score));
    return { s: stats(nums.map((n) => (n === null ? null : (n / c.max) * 20))), filled: rows.filter((r) => (values[key(c.kind, r.id)] ?? "").trim()).length };
  });
  const averageStats = stats([...averages.values()]);

  function set(name: string, v: string) {
    setValues((prev) => ({ ...prev, [name]: v }));
    setDirty(true);
  }

  function focus(col: number, row: number) {
    const c = columns[col];
    const r = rows[row];
    if (!c || !r) return;
    const el = refs.current.get(key(c.kind, r.id));
    el?.focus();
    el?.select();
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>, col: number, row: number) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      // Entrée : élève suivant (on n'envoie pas le formulaire au milieu de la saisie).
      e.preventDefault();
      if (row + 1 < rows.length) focus(col, row + 1);
      else focus(col + 1, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focus(col, row - 1);
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>, col: number, row: number) {
    const text = e.clipboardData.getData("text");
    if (!/[\n\t]/.test(text.trim())) return; // une seule valeur : collage normal
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n$/, "").split("\n");
    setValues((prev) => {
      const next = { ...prev };
      lines.forEach((line, i) => {
        line.split("\t").forEach((cell, j) => {
          const c = columns[col + j];
          const r = rows[row + i];
          if (c && r) next[key(c.kind, r.id)] = cell.trim();
        });
      });
      return next;
    });
    setDirty(true);
  }

  const fmt = (n: number | null | undefined) => (n == null ? "–" : String(round2(n)).replace(".", ","));

  return (
    <>
      <p className="mb-2 hidden text-xs text-slate-500 sm:block">{labels.keysHint}</p>
      <div ref={tableRef} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="py-2 text-start font-medium">{labels.student}</th>
              {columns.map((c) => (
                <th key={c.kind} className="px-1 py-2 text-center font-medium">
                  {c.label}
                  <span className="block font-normal">×{c.weight}{c.max !== 20 ? ` · /${c.max}` : ""}</span>
                </th>
              ))}
              <th className="px-1 py-2 text-center font-medium">{labels.average}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => {
              const avg = averages.get(r.id) ?? null;
              return (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="py-1.5 pe-2 font-medium">{r.name}</td>
                  {columns.map((c, ci) => {
                    const name = key(c.kind, r.id);
                    const v = values[name] ?? "";
                    const cell = readCell(v, c.max);
                    const tone = cell.invalid
                      ? "border-red-500 bg-red-50 text-red-800"
                      : cell.absent
                        ? "border-slate-300 bg-slate-100 text-slate-500"
                        : cell.score !== null && (cell.score / c.max) * 20 < 10
                          ? "border-slate-300 bg-white text-red-700"
                          : "border-slate-300 bg-white";
                    return (
                      <td key={c.kind} className="px-1 py-1.5 text-center">
                        <input
                          ref={(el) => {
                            if (el) refs.current.set(name, el);
                            else refs.current.delete(name);
                          }}
                          name={name}
                          value={v}
                          onChange={(e) => set(name, e.target.value)}
                          onKeyDown={(e) => onKey(e, ci, ri)}
                          onPaste={(e) => onPaste(e, ci, ri)}
                          onFocus={(e) => e.target.select()}
                          inputMode="decimal"
                          enterKeyHint="next"
                          dir="ltr"
                          autoComplete="off"
                          aria-label={`${c.label} ${r.name}`}
                          aria-invalid={cell.invalid || undefined}
                          title={cell.invalid ? labels.outOfRange.replace("{max}", String(c.max)) : undefined}
                          disabled={disabled}
                          className={`w-16 rounded-lg border px-1 py-2 text-center text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200 ${tone}`}
                        />
                      </td>
                    );
                  })}
                  <td className={`px-1 py-1.5 text-center font-semibold tabular-nums ${avg !== null && avg < 10 ? "text-red-700" : "text-slate-800"}`} dir="ltr">
                    {fmt(avg)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t-2 border-slate-200 text-xs text-slate-600">
              <tr>
                <td className="py-1.5 pe-2">{labels.filled}</td>
                {columnStats.map((s, i) => (
                  <td key={columns[i].kind} className="px-1 text-center tabular-nums" dir="ltr">{s.filled}/{rows.length}</td>
                ))}
                <td />
              </tr>
              {(
                [
                  [labels.classAverage, "mean"],
                  [labels.highest, "max"],
                  [labels.lowest, "min"],
                ] as const
              ).map(([label, field]) => (
                <tr key={field}>
                  <td className="py-1 pe-2">{label}</td>
                  {columnStats.map((s, i) => (
                    <td key={columns[i].kind} className="px-1 text-center tabular-nums" dir="ltr">{fmt(s.s?.[field])}</td>
                  ))}
                  <td className="px-1 text-center font-semibold tabular-nums" dir="ltr">{fmt(averageStats?.[field])}</td>
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      {dirty && !disabled && (
        <p role="status" className="sticky bottom-20 z-10 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 ring-1 ring-amber-200 sm:bottom-4">
          {labels.unsaved}
        </p>
      )}
    </>
  );
}
