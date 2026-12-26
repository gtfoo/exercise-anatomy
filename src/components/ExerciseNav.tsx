"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { Exercise } from "@/lib/exercises/types";
import { grouped, routeFor } from "@/lib/exercises";
import { useViewer } from "@/lib/store";
import { SearchField, SearchResults, useExerciseSearch, useKeptPlace } from "./ExerciseSearch";

/**
 * The exercise switcher as its own panel on the left of wide screens: a
 * search, then one block per category with the exercises as chips, the
 * current one filled; the list stays where it was scrolled to from one
 * exercise to the next. "/" goes to the search. Collapses to a tab on the
 * canvas edge (the owner asked for both panels to collapse, 2026-09-11).
 * Narrow screens have ExercisePicker, in the muscle panel.
 */
export default function ExerciseNav({ exercise }: { exercise: Exercise }) {
  const open = useViewer((s) => s.leftOpen);
  const setOpen = useViewer((s) => s.setLeftOpen);
  const input = useRef<HTMLInputElement>(null);
  const wanted = useRef(false);
  const search = useExerciseSearch();
  const { list, onScroll } = useKeptPlace("nav", open && !search.found);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || !window.matchMedia("(min-width: 48rem)").matches) return;
      if (e.target instanceof HTMLElement && e.target.closest("input:not([type=range]), textarea, select, dialog")) return;
      e.preventDefault();
      if (input.current) input.current.focus();
      else {
        wanted.current = true;
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
  useEffect(() => {
    if (open && wanted.current) input.current?.focus();
    wanted.current = false;
  }, [open]);
  if (!open) return null;
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-200 bg-white text-zinc-800 md:flex" aria-label="Exercises">
      <div className="shrink-0 border-b border-zinc-100 p-4 pb-3">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Exercises</h2>
          <button type="button" onClick={() => setOpen(false)} className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Hide the exercise list">
            ‹
          </button>
        </div>
        <SearchField search={search} id="nav" input={input} />
      </div>
      <div ref={list} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto p-4 pt-3">
        {search.found && (
          <div className="-mx-2">
            <SearchResults search={search} id="nav" current={exercise} />
          </div>
        )}
        <nav className={`flex-col gap-4 ${search.found ? "hidden" : "flex"}`}>
          {grouped.map((g) => (
            <div key={g.category}>
              <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{g.category}</h3>
              <div className="flex flex-wrap gap-1">
                {g.items.map((e) =>
                  e.slug === exercise.slug ? (
                    <span key={e.slug} className="rounded-full border border-zinc-900 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-white" aria-current="page">
                      {e.name}
                    </span>
                  ) : (
                    <Link
                      key={e.slug}
                      href={routeFor(e)}
                      className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] text-zinc-600 hover:border-zinc-400 hover:bg-white hover:text-zinc-900"
                    >
                      {e.name}
                    </Link>
                  ),
                )}
              </div>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
