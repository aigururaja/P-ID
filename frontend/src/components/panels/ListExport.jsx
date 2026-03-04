import { X, Download, FileSpreadsheet } from 'lucide-react'
import useDetectionStore from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

const LISTS = [
  { type: 'equipment', filterType: 'equipment', label: 'Equipment List', description: 'All detected equipment (pumps, vessels, exchangers)' },
  { type: 'valves', filterType: 'valve', label: 'Valve Schedule', description: 'All detected valves with type classification' },
  { type: 'instruments', filterType: 'instrument', label: 'Instrument Index', description: 'All detected instruments with function codes' },
  { type: 'lines', filterType: 'line', label: 'Line List', description: 'All detected pipelines and signal lines' },
]

function generateCsv(elements, listType) {
  const filtered = elements.filter((e) => {
    if (listType === 'equipment') return e.type === 'equipment'
    if (listType === 'valves') return e.type === 'valve'
    if (listType === 'instruments') return e.type === 'instrument'
    if (listType === 'lines') return e.type === 'line'
    return false
  })

  let csv = ''
  switch (listType) {
    case 'equipment':
      csv = 'Tag,Type,Subtype,Description,Confidence\n'
      filtered.forEach((e) => {
        csv += `"${e.tag || ''}","equipment","${e.subtype || ''}","${e.description || ''}","${Math.round(e.confidence * 100)}%"\n`
      })
      break
    case 'valves':
      csv = 'Tag,Valve Type,Description,Confidence\n'
      filtered.forEach((e) => {
        csv += `"${e.tag || ''}","${e.subtype || 'valve'}","${e.description || ''}","${Math.round(e.confidence * 100)}%"\n`
      })
      break
    case 'instruments':
      csv = 'Tag,Function,Type,Description,Confidence\n'
      filtered.forEach((e) => {
        const func = e.tag ? e.tag.split('-')[0] : ''
        csv += `"${e.tag || ''}","${func}","${e.subtype || ''}","${e.description || ''}","${Math.round(e.confidence * 100)}%"\n`
      })
      break
    case 'lines':
      csv = 'Line Number,Type,Description,Confidence\n'
      filtered.forEach((e) => {
        csv += `"${e.tag || ''}","${e.subtype || 'pipe'}","${e.description || ''}","${Math.round(e.confidence * 100)}%"\n`
      })
      break
  }
  return csv
}

export default function ListExport() {
  const toggleExport = useViewerStore((s) => s.toggleExport)
  const getFilteredElements = useDetectionStore((s) => s.getFilteredElements)
  const getCountsByType = useDetectionStore((s) => s.getCountsByType)
  const counts = getCountsByType()

  const typeCountMap = {
    equipment: counts.equipment || 0,
    valves: counts.valve || 0,
    instruments: counts.instrument || 0,
    lines: counts.line || 0,
  }

  const handleExport = (listType) => {
    const elements = getFilteredElements()
    const csv = generateCsv(elements, listType)
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${listType}_export.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="bg-white h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          <h3 className="font-semibold text-slate-800 text-sm">Export Lists</h3>
        </div>
        <button onClick={toggleExport} className="text-slate-400 hover:text-slate-600">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        <p className="text-sm text-slate-500">
          Download auto-generated engineering lists as CSV files.
        </p>

        {LISTS.map((list) => (
          <button
            key={list.type}
            onClick={() => handleExport(list.type)}
            className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200
              transition-all hover:border-blue-300 hover:bg-blue-50 group text-left"
          >
            <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center flex-shrink-0">
              <Download className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">{list.label}</span>
                <span className="text-xs text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-full">
                  {typeCountMap[list.type]} items
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{list.description}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
