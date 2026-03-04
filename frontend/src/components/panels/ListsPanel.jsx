import { useState } from 'react'
import { X, Download, ChevronUp, ChevronDown } from 'lucide-react'
import useDetectionStore from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'
import OpenSeadragon from 'openseadragon'

const TABS = [
  { key: 'equipment', label: 'Equipment', type: 'equipment', columns: ['Tag', 'Subtype', 'Description', 'Confidence'] },
  { key: 'valves', label: 'Valves', type: 'valve', columns: ['Tag', 'Valve Type', 'Description', 'Confidence'] },
  { key: 'instruments', label: 'Instruments', type: 'instrument', columns: ['Tag', 'Function', 'Type', 'Confidence'] },
  { key: 'lines', label: 'Lines', type: 'line', columns: ['Line Number', 'Type', 'Description', 'Confidence'] },
]

const ELEMENT_COLORS = {
  equipment: '#2ECC71',
  valve: '#E74C3C',
  instrument: '#3498DB',
  line: '#E67E22',
}

export default function ListsPanel() {
  const [activeTab, setActiveTab] = useState('equipment')
  const [sortCol, setSortCol] = useState(null)
  const [sortAsc, setSortAsc] = useState(true)
  const getFilteredElements = useDetectionStore((s) => s.getFilteredElements)
  const selectElement = useDetectionStore((s) => s.selectElement)
  const toggleLists = useViewerStore((s) => s.toggleLists)
  const openInspection = useViewerStore((s) => s.openInspection)
  const viewer = useViewerStore((s) => s.viewer)
  const imageWidth = useViewerStore((s) => s.imageWidth)
  const imageHeight = useViewerStore((s) => s.imageHeight)

  const tab = TABS.find((t) => t.key === activeTab)
  const filtered = getFilteredElements().filter((e) => e.type === tab.type)

  // Sort
  let sorted = [...filtered]
  if (sortCol !== null) {
    sorted.sort((a, b) => {
      let va, vb
      if (sortCol === 'Confidence') {
        va = a.confidence; vb = b.confidence
      } else if (sortCol === 'Tag' || sortCol === 'Line Number') {
        va = a.tag || ''; vb = b.tag || ''
      } else if (sortCol === 'Subtype' || sortCol === 'Valve Type' || sortCol === 'Type') {
        va = a.subtype || ''; vb = b.subtype || ''
      } else if (sortCol === 'Function') {
        va = a.tag ? a.tag.split('-')[0] : ''; vb = b.tag ? b.tag.split('-')[0] : ''
      } else {
        va = a.description || ''; vb = b.description || ''
      }
      if (typeof va === 'number') return sortAsc ? va - vb : vb - va
      return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va))
    })
  }

  const handleSort = (col) => {
    if (sortCol === col) {
      setSortAsc(!sortAsc)
    } else {
      setSortCol(col)
      setSortAsc(true)
    }
  }

  const handleRowClick = (elem) => {
    selectElement(elem.id)
    openInspection()
    if (viewer && imageWidth && imageHeight) {
      const aspectRatio = imageHeight / imageWidth
      const rect = new OpenSeadragon.Rect(
        elem.bbox.x - elem.bbox.w * 0.5,
        (elem.bbox.y - elem.bbox.h * 0.5) * aspectRatio,
        elem.bbox.w * 3,
        elem.bbox.h * 3 * aspectRatio
      )
      viewer.viewport.fitBounds(rect)
    }
  }

  const handleExport = () => {
    let csv = tab.columns.join(',') + '\n'
    sorted.forEach((e) => {
      const func = e.tag ? e.tag.split('-')[0] : ''
      const row = tab.columns.map((col) => {
        if (col === 'Tag' || col === 'Line Number') return `"${e.tag || ''}"`
        if (col === 'Subtype' || col === 'Valve Type' || col === 'Type') return `"${e.subtype || ''}"`
        if (col === 'Function') return `"${func}"`
        if (col === 'Description') return `"${e.description || ''}"`
        if (col === 'Confidence') return `"${Math.round(e.confidence * 100)}%"`
        return '""'
      })
      csv += row.join(',') + '\n'
    })

    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${tab.key}_list.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="bg-white h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-slate-200">
        <h3 className="font-semibold text-slate-800 text-sm">Engineering Lists</h3>
        <button onClick={toggleLists} className="text-slate-400 hover:text-slate-600">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => { setActiveTab(t.key); setSortCol(null) }}
            className={`flex-1 px-2 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === t.key
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ backgroundColor: ELEMENT_COLORS[t.type] }} />
            {t.label}
            <span className="ml-1 text-slate-400">({filtered.length !== sorted.length ? sorted.length : filtered.length})</span>
          </button>
        ))}
      </div>

      {/* Export button */}
      <div className="p-2 border-b border-slate-100">
        <button
          onClick={handleExport}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 rounded-lg hover:bg-emerald-100 transition-colors"
        >
          <Download className="w-3 h-3" />
          Export {tab.label} CSV
        </button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 sticky top-0">
            <tr>
              {tab.columns.map((col) => (
                <th
                  key={col}
                  onClick={() => handleSort(col)}
                  className="text-left px-2 py-1.5 text-slate-500 font-medium cursor-pointer hover:text-slate-700 select-none"
                >
                  <span className="flex items-center gap-0.5">
                    {col}
                    {sortCol === col && (sortAsc ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((elem) => {
              const func = elem.tag ? elem.tag.split('-')[0] : ''
              return (
                <tr
                  key={elem.id}
                  onClick={() => handleRowClick(elem)}
                  className="border-b border-slate-100 hover:bg-blue-50 cursor-pointer transition-colors"
                >
                  {tab.columns.map((col) => (
                    <td key={col} className="px-2 py-1.5 text-slate-700">
                      {col === 'Tag' || col === 'Line Number' ? (elem.tag || '-') :
                       col === 'Subtype' || col === 'Valve Type' || col === 'Type' ? (elem.subtype?.replace(/_/g, ' ') || '-') :
                       col === 'Function' ? func :
                       col === 'Description' ? (
                        <span className="truncate block max-w-[120px]">{elem.description || '-'}</span>
                       ) :
                       col === 'Confidence' ? (
                        <span className={`font-medium ${
                          elem.confidence >= 0.8 ? 'text-emerald-600' :
                          elem.confidence >= 0.5 ? 'text-amber-600' : 'text-red-600'
                        }`}>
                          {Math.round(elem.confidence * 100)}%
                        </span>
                       ) : '-'}
                    </td>
                  ))}
                </tr>
              )
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={tab.columns.length} className="px-2 py-8 text-center text-slate-400">
                  No {tab.label.toLowerCase()} detected at current accuracy level
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
