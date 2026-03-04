import { useState, useMemo } from 'react'
import { X, ArrowRight } from 'lucide-react'
import useDetectionStore, { ELEMENT_COLORS } from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

export default function ThreePointView() {
  const [levels, setLevels] = useState([75, 85, 95])
  const allElements = useDetectionStore((s) => s.allElements)
  const toggleComparison = useViewerStore((s) => s.toggleComparison)

  const panels = useMemo(() => {
    return levels.map((level) => {
      const threshold = level / 100
      const elements = allElements.filter((e) => e.confidence >= threshold)
      const counts = {}
      for (const e of elements) {
        counts[e.type] = (counts[e.type] || 0) + 1
      }
      return { level, total: elements.length, counts }
    })
  }, [allElements, levels])

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-8">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[80vh] overflow-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-800">Three-Point Accuracy Comparison</h2>
          <button onClick={toggleComparison} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Level inputs */}
        <div className="flex items-center justify-center gap-4 p-4 bg-slate-50 border-b border-slate-200">
          {levels.map((level, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={100}
                value={level}
                onChange={(e) => {
                  const newLevels = [...levels]
                  newLevels[i] = Math.min(100, Math.max(0, Number(e.target.value)))
                  setLevels(newLevels)
                }}
                className="w-20 px-3 py-2 text-center font-bold border border-slate-200 rounded-lg"
              />
              <span className="text-sm text-slate-500">%</span>
              {i < levels.length - 1 && <ArrowRight className="w-4 h-4 text-slate-300 mx-2" />}
            </div>
          ))}
        </div>

        {/* Comparison panels */}
        <div className="grid grid-cols-3 divide-x divide-slate-200">
          {panels.map((panel, i) => (
            <div key={i} className="p-6">
              <div className="text-center mb-4">
                <span className="text-3xl font-bold text-slate-800">{panel.level}%</span>
                <p className="text-sm text-slate-500 mt-1">{panel.total} elements</p>
              </div>

              <div className="space-y-2">
                {Object.entries(panel.counts).map(([type, count]) => (
                  <div key={type} className="flex items-center gap-2 text-sm">
                    <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: ELEMENT_COLORS[type] }} />
                    <span className="flex-1 text-slate-600 capitalize">{type.replace(/_/g, ' ')}</span>
                    <span className="font-semibold text-slate-800">{count}</span>
                  </div>
                ))}
              </div>

              {/* Direction indicator */}
              <div className="mt-4 pt-4 border-t border-slate-100 text-center">
                {i === 0 && (
                  <span className="text-xs text-amber-600 font-medium">
                    More detections, lower precision
                  </span>
                )}
                {i === 1 && (
                  <span className="text-xs text-blue-600 font-medium">
                    Balanced
                  </span>
                )}
                {i === 2 && (
                  <span className="text-xs text-emerald-600 font-medium">
                    Fewer detections, higher precision
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
