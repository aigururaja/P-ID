import { useMemo } from 'react'
import useDetectionStore, { ELEMENT_COLORS, ELEMENT_LABELS } from '../../stores/detectionStore'

export default function AccuracySlider() {
  const confidenceThreshold = useDetectionStore((s) => s.confidenceThreshold)
  const setConfidenceThreshold = useDetectionStore((s) => s.setConfidenceThreshold)
  const getCountsByType = useDetectionStore((s) => s.getCountsByType)
  const allElements = useDetectionStore((s) => s.allElements)

  const counts = getCountsByType()
  const totalVisible = Object.values(counts).reduce((a, b) => a + b, 0)

  // Color for the slider based on threshold level
  const sliderColor = confidenceThreshold < 30
    ? '#ef4444'
    : confidenceThreshold < 70
      ? '#f59e0b'
      : '#10b981'

  return (
    <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-700">Accuracy Threshold</h3>
        <span
          className="text-2xl font-bold tabular-nums"
          style={{ color: sliderColor }}
        >
          {confidenceThreshold}%
        </span>
      </div>

      {/* Slider */}
      <input
        type="range"
        min={0}
        max={100}
        value={confidenceThreshold}
        onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
        className="w-full h-2 rounded-full appearance-none cursor-pointer"
        style={{
          background: `linear-gradient(to right, ${sliderColor} 0%, ${sliderColor} ${confidenceThreshold}%, #e2e8f0 ${confidenceThreshold}%, #e2e8f0 100%)`,
        }}
      />

      <div className="flex justify-between text-xs text-slate-400 mt-1">
        <span>All detections</span>
        <span>High confidence</span>
      </div>

      {/* Detection counts */}
      <div className="mt-4 pt-3 border-t border-slate-100">
        <div className="text-sm font-medium text-slate-600 mb-2">
          Detected: <span className="font-bold text-slate-800">{totalVisible}</span> elements
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(ELEMENT_LABELS).map(([type, label]) => (
            <div key={type} className="flex items-center gap-1.5 text-xs text-slate-500">
              <span
                className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                style={{ backgroundColor: ELEMENT_COLORS[type] }}
              />
              <span className="truncate">{label}</span>
              <span className="font-semibold text-slate-700 ml-auto">{counts[type] || 0}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
