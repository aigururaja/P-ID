import useDetectionStore, { ELEMENT_COLORS, ELEMENT_LABELS } from '../../stores/detectionStore'
import { Eye, EyeOff } from 'lucide-react'

export default function TypeToggles() {
  const typeVisibility = useDetectionStore((s) => s.typeVisibility)
  const toggleType = useDetectionStore((s) => s.toggleType)
  const getCountsByType = useDetectionStore((s) => s.getCountsByType)

  const counts = getCountsByType()

  return (
    <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-4">
      <h3 className="text-sm font-semibold text-slate-700 mb-3">Element Types</h3>

      <div className="space-y-1.5">
        {Object.entries(ELEMENT_LABELS).map(([type, label]) => {
          const visible = typeVisibility[type]
          const color = ELEMENT_COLORS[type]
          const count = counts[type] || 0

          return (
            <button
              key={type}
              onClick={() => toggleType(type)}
              className={`
                w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm
                transition-all duration-150
                ${visible
                  ? 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                  : 'bg-slate-50/50 text-slate-400 hover:bg-slate-100/50'
                }
              `}
            >
              <span
                className="w-3 h-3 rounded-sm flex-shrink-0 transition-opacity"
                style={{
                  backgroundColor: color,
                  opacity: visible ? 1 : 0.3,
                }}
              />
              <span className="flex-1 text-left font-medium truncate">{label}</span>
              <span className={`text-xs font-semibold ${visible ? 'text-slate-600' : 'text-slate-300'}`}>
                {count}
              </span>
              {visible
                ? <Eye className="w-3.5 h-3.5 text-slate-400" />
                : <EyeOff className="w-3.5 h-3.5 text-slate-300" />
              }
            </button>
          )
        })}
      </div>
    </div>
  )
}
