import { create } from 'zustand'

export const ELEMENT_COLORS = {
  valve: '#E74C3C',
  instrument: '#3498DB',
  equipment: '#2ECC71',
  line: '#E67E22',
  text: '#9B59B6',
  control_logic: '#1ABC9C',
  note: '#95A5A6',
  legend: '#FF4444',
  legend_item: '#00CC88',
}

export const ELEMENT_LABELS = {
  valve: 'Valves',
  instrument: 'Instruments',
  equipment: 'Equipment',
  line: 'Lines',
  text: 'Text/Tags',
  control_logic: 'Control Logic',
  note: 'Notes',
  legend: 'Legend Table',
  legend_item: 'Legend Items',
}

const useDetectionStore = create((set, get) => ({
  // All detections (unfiltered)
  allElements: [],
  pidId: null,

  // Filter state
  confidenceThreshold: 50,
  typeVisibility: {
    valve: true,
    instrument: true,
    equipment: true,
    line: true,
    text: true,
    control_logic: true,
    note: true,
    legend: true,
    legend_item: true,
  },

  // Selected element
  selectedElementId: null,
  highlightedElementIds: [],

  // Search
  searchQuery: '',

  // Actions
  setElements: (elements, pidId) => set({ allElements: elements, pidId }),

  setConfidenceThreshold: (threshold) => set({ confidenceThreshold: threshold }),

  toggleType: (type) => set((state) => ({
    typeVisibility: {
      ...state.typeVisibility,
      [type]: !state.typeVisibility[type],
    },
  })),

  setTypeVisibility: (type, visible) => set((state) => ({
    typeVisibility: { ...state.typeVisibility, [type]: visible },
  })),

  selectElement: (id) => set({ selectedElementId: id }),
  clearSelection: () => set({ selectedElementId: null }),

  setHighlightedElements: (ids) => set({ highlightedElementIds: ids }),
  clearHighlights: () => set({ highlightedElementIds: [] }),

  setSearchQuery: (query) => set({ searchQuery: query }),

  updateElement: (id, updates) => set((state) => ({
    allElements: state.allElements.map((e) =>
      e.id === id ? { ...e, ...updates } : e
    ),
  })),

  removeElement: (id) => set((state) => ({
    allElements: state.allElements.filter((e) => e.id !== id),
    selectedElementId: state.selectedElementId === id ? null : state.selectedElementId,
  })),

  addElement: (element) => set((state) => ({
    allElements: [...state.allElements, element],
  })),

  batchUpdateElements: (updates) => set((state) => {
    const updateMap = new Map(updates.map((u) => [u.id, u]))
    return {
      allElements: state.allElements.map((e) => {
        const upd = updateMap.get(e.id)
        return upd ? { ...e, ...upd } : e
      }),
    }
  }),

  // Computed: filtered elements based on confidence + type toggles
  getFilteredElements: () => {
    const { allElements, confidenceThreshold, typeVisibility } = get()
    const threshold = confidenceThreshold / 100
    return allElements.filter(
      (e) => e.confidence >= threshold && typeVisibility[e.type]
    )
  },

  // Computed: count by type (respecting confidence threshold only)
  getCountsByType: () => {
    const { allElements, confidenceThreshold } = get()
    const threshold = confidenceThreshold / 100
    const counts = {}
    for (const type of Object.keys(ELEMENT_COLORS)) {
      counts[type] = allElements.filter(
        (e) => e.type === type && e.confidence >= threshold
      ).length
    }
    return counts
  },

  // Computed: search results
  getSearchResults: () => {
    const { allElements, searchQuery, confidenceThreshold } = get()
    if (!searchQuery.trim()) return []
    const q = searchQuery.toLowerCase()
    const threshold = confidenceThreshold / 100
    return allElements
      .filter((e) => e.confidence >= threshold)
      .filter((e) =>
        (e.tag && e.tag.toLowerCase().includes(q)) ||
        (e.description && e.description.toLowerCase().includes(q)) ||
        (e.subtype && e.subtype.toLowerCase().includes(q))
      )
  },

  // Get element by ID
  getElementById: (id) => get().allElements.find((e) => e.id === id),
}))

export default useDetectionStore
