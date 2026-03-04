import { useState } from 'react'
import { Plus, X, Check } from 'lucide-react'
import useViewerStore from '../../stores/viewerStore'
import useDetectionStore, { ELEMENT_LABELS } from '../../stores/detectionStore'
import useCorrectionStore from '../../stores/correctionStore'
import { saveCorrection } from '../../api/client'

const ELEMENT_TYPES = Object.keys(ELEMENT_LABELS)

export default function AddElementMode() {
  const addElementMode = useViewerStore((s) => s.addElementMode)
  const setAddElementMode = useViewerStore((s) => s.setAddElementMode)
  const addElement = useDetectionStore((s) => s.addElement)
  const pidId = useDetectionStore((s) => s.pidId)
  const addCorrection = useCorrectionStore((s) => s.addCorrection)

  const [newType, setNewType] = useState('valve')
  const [newTag, setNewTag] = useState('')

  if (!addElementMode) {
    return (
      <button
        onClick={() => setAddElementMode(true)}
        className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 text-sm font-medium rounded-lg hover:bg-slate-200 transition-colors"
      >
        <Plus className="w-4 h-4" />
        Add Missing Element
      </button>
    )
  }

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-semibold text-amber-800">Add Missing Element</h4>
        <button onClick={() => setAddElementMode(false)} className="text-amber-600 hover:text-amber-800">
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-amber-700 mb-3">
        Draw a bounding box on the P&ID where the missed element is located.
        (Click and drag on the viewer)
      </p>

      <div className="space-y-2">
        <select
          value={newType}
          onChange={(e) => setNewType(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-amber-200 rounded-lg bg-white"
        >
          {ELEMENT_TYPES.map((t) => (
            <option key={t} value={t}>{ELEMENT_LABELS[t]}</option>
          ))}
        </select>

        <input
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          placeholder="Tag name (e.g., FV-3042)"
          className="w-full px-3 py-2 text-sm border border-amber-200 rounded-lg"
        />

        <p className="text-xs text-amber-600 italic">
          Manual bounding box drawing will be implemented in the next iteration.
          For now, elements are added at the center of the current viewport.
        </p>

        <button
          onClick={async () => {
            const elem = {
              id: crypto.randomUUID(),
              type: newType,
              subtype: '',
              tag: newTag,
              confidence: 1.0,
              bbox: { x: 0.45, y: 0.45, w: 0.05, h: 0.05 },
              description: 'Human-added element',
              corrected: true,
              corrected_by_human: true,
            }

            addElement(elem)
            addCorrection({ elementId: elem.id, action: 'add' })

            if (pidId) {
              await saveCorrection(pidId, {
                action: 'add',
                corrected_data: elem,
              })
            }

            setNewTag('')
            setAddElementMode(false)
          }}
          className="w-full flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700"
        >
          <Check className="w-4 h-4" />
          Add Element
        </button>
      </div>
    </div>
  )
}
