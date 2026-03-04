import { create } from 'zustand'

const useCorrectionStore = create((set, get) => ({
  corrections: [],

  addCorrection: (correction) => set((state) => ({
    corrections: [...state.corrections, correction],
  })),

  getCorrectionCount: () => get().corrections.length,

  reset: () => set({ corrections: [] }),
}))

export default useCorrectionStore
