import { create } from 'zustand'

const useViewerStore = create((set) => ({
  // Viewer instance
  viewer: null,
  setViewer: (viewer) => set({ viewer }),

  // Zoom level for semantic zoom
  zoomLevel: 1,
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),

  // Panels
  showInspection: false,
  showQuery: false,
  showInventory: false,
  showExport: false,
  showHeatmap: false,
  showComparison: false,
  showLists: false,

  toggleInspection: () => set((s) => ({ showInspection: !s.showInspection })),
  toggleQuery: () => set((s) => ({ showQuery: !s.showQuery })),
  toggleInventory: () => set((s) => ({ showInventory: !s.showInventory })),
  toggleExport: () => set((s) => ({ showExport: !s.showExport })),
  toggleHeatmap: () => set((s) => ({ showHeatmap: !s.showHeatmap })),
  toggleComparison: () => set((s) => ({ showComparison: !s.showComparison })),
  toggleLists: () => set((s) => ({ showLists: !s.showLists })),

  openInspection: () => set({ showInspection: true }),
  closeInspection: () => set({ showInspection: false }),

  // Add element mode
  addElementMode: false,
  setAddElementMode: (mode) => set({ addElementMode: mode }),

  // Template selection mode
  templateSelectMode: false,
  setTemplateSelectMode: (mode) => set({ templateSelectMode: mode }),

  // Image dimensions (for coordinate mapping)
  imageWidth: 0,
  imageHeight: 0,
  setImageDimensions: (w, h) => set({ imageWidth: w, imageHeight: h }),
}))

export default useViewerStore
