import { CheckCircle } from 'lucide-react'
import useCorrectionStore from '../../stores/correctionStore'

export default function CorrectionSummary() {
  const correctionCount = useCorrectionStore((s) => s.getCorrectionCount())

  if (correctionCount === 0) return null

  return (
    <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-4">
      <div className="flex items-center gap-2">
        <CheckCircle className="w-4 h-4 text-emerald-500" />
        <span className="text-sm font-semibold text-slate-700">
          {correctionCount} correction{correctionCount !== 1 ? 's' : ''} made
        </span>
      </div>
      <p className="text-xs text-slate-400 mt-1">
        Corrections are saved and will improve future AI detection accuracy.
      </p>
    </div>
  )
}
