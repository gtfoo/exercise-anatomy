"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { exercises, grouped, routeFor } from "@/lib/exercises";
import type { Exercise } from "@/lib/exercises/types";
import { findExercises, type Found } from "@/lib/search";

/** A search in progress, shared by the wide screens' list and the phones' sheet. */
export function useExerciseSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = useMemo(() => findExercises(query), [query]);
  const change = (q: string) => {
    setQuery(q);
    setAt(0);
  };
  /** Arrows move through the results, Enter opens one, Escape clears the search first. */
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      change("");
    } else if (found?.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setAt((at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    } else if (found?.length && e.key === "Enter") {
      e.preventDefault();
      router.push(routeFor(found[at].exercise));
      return true;
    }
    return false;
  };
  return { query, change, found, at, onKeyDown };
}
export type ExerciseSearch = ReturnType<typeof useExerciseSearch>;

function Magnifier() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3.5 3.5" />
    </svg>
  );
}

/** The field. 16 px type on phones: anything smaller and iOS zooms the page in when it is tapped. */
export function SearchField({ search, id, input, onOpened, large = false }: { search: ExerciseSearch; id: string; input: RefObject<HTMLInputElement | null>; onOpened?: () => void; large?: boolean }) {
  const { query, change, found, at, onKeyDown } = search;
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 rounded-md border border-zinc-300 bg-white focus-within:border-zinc-500 focus-within:ring-2 focus-within:ring-zinc-200 ${large ? "h-11 pr-1 pl-3" : "h-8 pr-1 pl-2"}`}>
      <Magnifier />
      <input
        ref={input}
        type="text"
        inputMode="search"
        enterKeyHint="go"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        role="combobox"
        aria-label="Search exercises"
        aria-expanded={!!found}
        aria-controls={`${id}-results`}
        aria-activedescendant={found?.length ? `${id}-${found[at].exercise.slug}` : undefined}
        placeholder={large ? "Exercise, sport or muscle" : "Search"}
        value={query}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (onKeyDown(e)) onOpened?.();
        }}
        className={`min-w-0 flex-1 bg-transparent text-zinc-900 outline-none placeholder:text-zinc-400 ${large ? "text-base" : "text-xs"}`}
      />
      {query && (
        <button
          type="button"
          onClick={() => {
            change("");
            input.current?.focus();
          }}
          className={`grid shrink-0 place-items-center rounded text-zinc-400 hover:text-zinc-700 ${large ? "h-9 w-9 text-lg" : "h-6 w-6 text-sm"}`}
          aria-label="Clear the search"
        >
          ×
        </button>
      )}
    </div>
  );
}

/** What was found, best first; the one Enter opens is shaded. */
export function SearchResults({ search, id, current, onOpened, large = false }: { search: ExerciseSearch; id: string; current: Exercise; onOpened?: () => void; large?: boolean }) {
  const { query, found, at } = search;
  const marked = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    marked.current?.scrollIntoView({ block: "nearest" });
  }, [at, found]);
  if (!found) return null;
  return (
    <>
      <p className={found.length ? "sr-only" : `text-zinc-500 ${large ? "px-4 py-6 text-center text-sm" : "text-xs"}`} role="status">
        {found.length ? `${found.length} found` : `Nothing found for “${query.trim()}”`}
      </p>
      <div id={`${id}-results`} role="listbox" aria-label="Exercises found" className="flex flex-col">
        {found.map((f, i) => (
          <Row key={f.exercise.slug} id={`${id}-${f.exercise.slug}`} found={f} marked={i === at} here={f.exercise.slug === current.slug} link={i === at ? marked : undefined} onOpened={onOpened} large={large} />
        ))}
      </div>
    </>
  );
}

function Row({ id, found, marked, here, link, onOpened, large }: { id: string; found: Found; marked: boolean; here: boolean; link?: RefObject<HTMLAnchorElement | null>; onOpened?: () => void; large: boolean }) {
  const { exercise, works } = found;
  return (
    <Link
      ref={link}
      id={id}
      role="option"
      aria-selected={marked}
      href={routeFor(exercise)}
      onClick={onOpened}
      className={`flex flex-col justify-center rounded-md ${large ? "min-h-12 px-3 py-1.5 active:bg-zinc-100" : "px-2 py-1 hover:bg-zinc-100"} ${marked ? "bg-zinc-100" : ""}`}
    >
      <span className={`${large ? "text-base" : "text-xs"} ${here ? "font-semibold" : ""} text-zinc-900`}>{exercise.name}</span>
      <span className={`${large ? "text-xs" : "text-[10px]"} text-zinc-500`}>
        {exercise.category}
        {works ? ` · works ${works[0].toLowerCase()}${works.slice(1)}` : ""}
        {here ? " · showing now" : ""}
      </span>
    </Link>
  );
}

/** Where each exercise list was left. Every page draws its own, which would start from the top again. */
const left: Record<string, number> = {};

/**
 * An exercise list that stays where it was from one page to the next (owner, 2026-12-26: "it's always jumping to the
 * top"). Only when the exercise shown is out of sight there (come to by the search, a link or the back button) does it
 * move, to have it in the middle. `shown` is false while the list itself is not on the screen.
 */
export function useKeptPlace(id: string, shown: boolean) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!shown || !el?.clientHeight) return;
    el.scrollTop = left[id] ?? 0;
    const here = el.querySelector('[aria-current="page"]')?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (here && (here.bottom <= box.top || here.top >= box.bottom)) el.scrollTop += here.top - box.top - (box.height - here.height) / 2;
  }, [id, shown]);
  const onScroll = () => {
    if (shown && list.current) left[id] = list.current.scrollTop;
  };
  return { list, onScroll };
}

/**
 * Phones: a button that looks like the field, and behind it a full-screen sheet with the field at the top, where the
 * keyboard cannot cover it, and every exercise under its category until something is typed. A <dialog>, so the focus stays
 * in it, and Escape and Android's back gesture close it.
 */
export function ExercisePicker({ exercise }: { exercise: Exercise }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const search = useExerciseSearch();
  const { list, onScroll } = useKeptPlace("sheet", open && !search.found);
  const close = () => sheet.current?.close();
  useEffect(() => {
    if (!search.query) return;
    list.current?.scrollTo({ top: 0 });
  }, [search.query, list]);
  // turned to a wide screen, or the window drawn wider: the list beside the figure takes over
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 48rem)");
    const onChange = () => wide.matches && sheet.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);
  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          sheet.current?.showModal();
          input.current?.focus(); // in the tap itself, or iOS does not bring up the keyboard
        }}
        className="mb-3 flex h-11 w-full items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 text-left text-sm text-zinc-500 active:bg-zinc-50"
        aria-haspopup="dialog"
      >
        <Magnifier />
        Search {exercises.length - 1} exercises
      </button>
      <dialog
        ref={sheet}
        onClose={() => {
          setOpen(false);
          search.change("");
        }}
        aria-label="Exercises"
        className="m-0 h-dvh max-h-none w-full max-w-none flex-col bg-white text-zinc-800 open:flex"
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-zinc-200 py-2 pr-1 pl-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <SearchField search={search} id="sheet" input={input} onOpened={close} large />
          <button type="button" onClick={close} className="h-11 shrink-0 px-3 text-sm text-zinc-600 active:text-zinc-900">
            Close
          </button>
        </div>
        <div ref={list} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {search.found ? (
            <div className="pt-1">
              <SearchResults search={search} id="sheet" current={exercise} onOpened={close} large />
            </div>
          ) : (
            open && (
              <nav aria-label="All exercises">
                {grouped.map((g) => (
                  <section key={g.category}>
                    <h2 className="sticky top-0 bg-white px-3 pt-4 pb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">{g.category}</h2>
                    {g.items.map((e) => (
                      <Link
                        key={e.slug}
                        href={routeFor(e)}
                        onClick={close}
                        aria-current={e.slug === exercise.slug ? "page" : undefined}
                        className={`flex min-h-11 items-center justify-between gap-3 rounded-md px-3 text-base text-zinc-900 active:bg-zinc-100 ${e.slug === exercise.slug ? "bg-zinc-100 font-semibold" : ""}`}
                      >
                        {e.name}
                        {e.slug === exercise.slug && <span className="shrink-0 text-xs font-normal text-zinc-500">showing now</span>}
                      </Link>
                    ))}
                  </section>
                ))}
              </nav>
            )
          )}
        </div>
      </dialog>
    </div>
  );
}
