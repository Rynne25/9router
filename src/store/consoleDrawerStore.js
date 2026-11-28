import { create } from "zustand";

export const useConsoleDrawerStore = create((set) => ({
  open: false,
  setOpen: (open) => set({ open: Boolean(open) }),
  toggle: () => set((s) => ({ open: !s.open })),
}));
