import { useState, useMemo } from 'react'
import { X, ArrowUpDown, Search } from 'lucide-react'
import OpenSeadragon from 'openseadragon'
import useDetectionStore, { ELEMENT_COLORS, ELEMENT_LABELS } from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

export default function InventoryTable() {
  const [sortKey, setSortKey] = useState('type')
  const [sortDir, setSortDir] = useState('asc')
  const [filter, setFilter] = useState('')
  const getFilteredElements = useDetectionStore((s) => s.getFilteredElements)
  const selectElement = useDetectionStore((s) => s.selectElement)
  const toggleInventory = useViewerStore((s) => s.toggleInventory)
  const viewer = useViewerStore((s) => s.viewer)
  const openInspection = useViewerStore((s) => s.openInspection)

  const elements = getFilteredElements()

  const sorted = useMemo(() => {
    let items = [...elements]

    // Filter
    if (filter) {
      const q = filter.toLowerCase()
      items = items.filter((e) =>
        (e.tag && e.tag.toLowerCase().includes(q)) ||
        (e.type && e.type.toLowerCase().includes(q)) ||
        (e.subtype && e.subtype.toLowerCase().includes(q)) ||
        (e.description && e.description.toLowerCase().includes(q))
      )
    }

    // Sort
    items.sort((a, b) => {
      let av = a[sortKey] ?? ''
      let bv = b[sortKey] ?? ''
      if (sortKey === 'confidence') {
        return sortDir === 'asc' ? av - bv : bv - av
      }
      av = String(av).toLowerCase()
      bv = String(bv).toLowerCase()
      return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
    })

    return items
  }, [elements, sortKey, sortDir, filter])

  const handleSort = (key) => {
    if (key === sortKey) {
      setSortDir((d) => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const handleRowClick = (elem) => {
    selectElement(elem.id)
    openInspection()
    if (viewer) {
      const { bbox } = elem
      const rect = new OpenSeadragon.Rect(
        bbox.x - bbox.w * 0.5,
        bbox.y - bbox.h * 0.5,
        bbox.w * 3,
        bbox.h * 3
      )
      viewer.viewport.fitBounds(rect)
    }
  }

  const SortHeader = ({ label, field }) => (
    <th
      onClick={() => handleSort(field)}
      className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-700 select-none"
    >
      <span className="flex items-center gap-1">
        {label}
        <ArrowUpDown className="w-3 h-3" />
      </span>
    </th>
  )

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <h3 className="font-semibold text-slate-800 text-sm">
          Element Inventory ({sorted.length})
        </h3>
        <button onClick={toggleInventory} className="text-slate-400 hover:text-slate-600">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Filter */}
      <div className="px-4 py-2 border-b border-slate-100">
        <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-1.5">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter elements..."
            className="flex-1 text-sm bg-transparent outline-none placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
            <tr>
              <SortHeader label="Type" field="type" />
              <SortHeader label="Tag" field="tag" />
              <SortHeader label="Confidence" field="confidence" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((elem) => (
              <tr
                key={elem.id}
                onClick={() => handleRowClick(elem)}
                className="border-b border-slate-100 cursor-pointer hover:bg-blue-50 transition-colors"
              >
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: ELEMENT_COLORS[elem.type] }} />
                    <span className="text-xs text-slate-600">{ELEMENT_LABELS[elem.type]}</span>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <span className="font-medium text-slate-800">{elem.tag || '—'}</span>
                  {elem.subtype && (
                    <span className="block text-xs text-slate-400">{elem.subtype.replace(/_/g, ' ')}</span>
                  )}
                </td>
                <td className="px-3 py-2 tabular-nums text-xs">
                  <span className={
                    elem.confidence > 0.8 ? 'text-emerald-600' :
                    elem.confidence > 0.5 ? 'text-amber-600' : 'text-red-500'
                  }>
                    {Math.round(elem.confidence * 100)}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
