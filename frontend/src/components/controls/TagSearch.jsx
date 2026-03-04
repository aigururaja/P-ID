import { useState, useMemo, useCallback } from 'react'
import { Search, X, ChevronUp, ChevronDown } from 'lucide-react'
import OpenSeadragon from 'openseadragon'
import useDetectionStore, { ELEMENT_COLORS } from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

export default function TagSearch() {
  const [focused, setFocused] = useState(false)
  const [matchIndex, setMatchIndex] = useState(0)
  const searchQuery = useDetectionStore((s) => s.searchQuery)
  const setSearchQuery = useDetectionStore((s) => s.setSearchQuery)
  const getSearchResults = useDetectionStore((s) => s.getSearchResults)
  const selectElement = useDetectionStore((s) => s.selectElement)
  const setHighlightedElements = useDetectionStore((s) => s.setHighlightedElements)
  const clearHighlights = useDetectionStore((s) => s.clearHighlights)
  const viewer = useViewerStore((s) => s.viewer)
  const openInspection = useViewerStore((s) => s.openInspection)

  const results = getSearchResults()

  const zoomToElement = useCallback((elem) => {
    if (!viewer) return
    const { bbox } = elem
    const rect = new OpenSeadragon.Rect(
      bbox.x - bbox.w * 0.5,
      bbox.y - bbox.h * 0.5,
      bbox.w * 3,
      bbox.h * 3
    )
    viewer.viewport.fitBounds(rect)
    selectElement(elem.id)
    setHighlightedElements([elem.id])
    openInspection()
  }, [viewer, selectElement, setHighlightedElements, openInspection])

  const handleSelect = useCallback((elem, idx) => {
    setMatchIndex(idx)
    zoomToElement(elem)
    setFocused(false)
  }, [zoomToElement])

  const navigateResults = useCallback((dir) => {
    if (results.length === 0) return
    const newIdx = (matchIndex + dir + results.length) % results.length
    setMatchIndex(newIdx)
    zoomToElement(results[newIdx])
  }, [results, matchIndex, zoomToElement])

  const handleClear = () => {
    setSearchQuery('')
    clearHighlights()
    setMatchIndex(0)
  }

  return (
    <div className="relative">
      <div className="flex items-center bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden">
        <Search className="w-4 h-4 text-slate-400 ml-3 flex-shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value)
            setMatchIndex(0)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 200)}
          placeholder="Search tags (e.g., FV-3042)"
          className="flex-1 px-3 py-2.5 text-sm bg-transparent outline-none placeholder:text-slate-400"
        />
        {searchQuery && (
          <>
            {results.length > 0 && (
              <div className="flex items-center gap-0.5 mr-1">
                <span className="text-xs text-slate-500 tabular-nums">
                  {matchIndex + 1}/{results.length}
                </span>
                <button onClick={() => navigateResults(-1)} className="p-1 hover:bg-slate-100 rounded">
                  <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                </button>
                <button onClick={() => navigateResults(1)} className="p-1 hover:bg-slate-100 rounded">
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                </button>
              </div>
            )}
            <button onClick={handleClear} className="p-2 hover:bg-slate-100">
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </>
        )}
      </div>

      {/* Dropdown results */}
      {focused && searchQuery && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-64 overflow-y-auto z-50">
          {results.map((elem, i) => (
            <button
              key={elem.id}
              onMouseDown={() => handleSelect(elem, i)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-blue-50 transition-colors
                ${i === matchIndex ? 'bg-blue-50' : ''}`}
            >
              <span
                className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                style={{ backgroundColor: ELEMENT_COLORS[elem.type] }}
              />
              <span className="font-medium text-slate-700">{elem.tag || elem.subtype || elem.type}</span>
              <span className="text-xs text-slate-400 truncate flex-1">{elem.description}</span>
              <span className="text-xs text-slate-400">{Math.round(elem.confidence * 100)}%</span>
            </button>
          ))}
        </div>
      )}

      {focused && searchQuery && results.length === 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 p-4 text-center z-50">
          <p className="text-sm text-slate-500">No match found</p>
          <p className="text-xs text-slate-400 mt-1">Try adjusting the accuracy slider lower</p>
        </div>
      )}
    </div>
  )
}
