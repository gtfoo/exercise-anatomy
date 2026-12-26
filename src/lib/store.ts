import { create } from "zustand";

type ViewerState = {
  t: number;
  playing: boolean;
  /** Playback rate: 1 is the movement's real tempo, 0.5 half of it. */
  speed: 1 | 0.5;
  hovered: string | null;
  /** The part whose name the mouse is over in the panel's list: while it is, everything covering it is faded as if it were selected (owner, 2026-12-26). Over the figure itself a part only glows, or the whole body would flicker as it is turned. */
  previewed: string | null;
  selected: string | null;
  /** On a page with both lists (the atlas): which one the panel shows and the figure lets the reader pick. */
  tab: "muscles" | "bones" | "ligaments" | "tendons" | "nerves";
  setTab: (tab: "muscles" | "bones" | "ligaments" | "tendons" | "nerves") => void;
  /** The exercise panel (left) and the muscle panel (right) on wide screens; both collapse to a tab. */
  leftOpen: boolean;
  rightOpen: boolean;
  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  setT: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setSpeed: (speed: 1 | 0.5) => void;
  setHovered: (id: string | null) => void;
  setPreviewed: (id: string | null) => void;
  /** Click semantics: clicking the selected muscle again deselects it. */
  setSelected: (id: string | null) => void;
};

export const useViewer = create<ViewerState>((set) => ({
  t: 0,
  playing: true,
  speed: 1,
  hovered: null,
  previewed: null,
  selected: null,
  tab: "muscles",
  setTab: (tab) => set({ tab, hovered: null, previewed: null, selected: null }),
  leftOpen: true,
  rightOpen: true,
  setLeftOpen: (leftOpen) => set({ leftOpen }),
  setRightOpen: (rightOpen) => set({ rightOpen }),
  setT: (t) => set({ t }),
  setPlaying: (playing) => set({ playing }),
  togglePlaying: () => set((s) => ({ playing: !s.playing })),
  setSpeed: (speed) => set({ speed }),
  setHovered: (hovered) => set({ hovered }),
  setPreviewed: (id) => set({ hovered: id, previewed: id }),
  setSelected: (id) => set((s) => ({ selected: s.selected === id ? null : id })),
}));
