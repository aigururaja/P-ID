import { useState, useMemo } from 'react'
import { X, Check, Trash2, CheckCircle, Minimize2, Loader2 } from 'lucide-react'
import useDetectionStore, { ELEMENT_COLORS, ELEMENT_LABELS } from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'
import useCorrectionStore from '../../stores/correctionStore'
import { saveCorrection, tightenBbox } from '../../api/client'

const ELEMENT_TYPES = Object.keys(ELEMENT_LABELS)

const SUBTYPES = {
  valve: ['gate_valve', 'globe_valve', 'control_valve', 'check_valve', 'ball_valve', 'butterfly_valve', 'relief_valve', 'safety_valve'],
  instrument: ['pressure_transmitter', 'flow_transmitter', 'temperature_transmitter', 'level_transmitter', 'pressure_controller', 'flow_controller', 'level_controller', 'indicator', 'recorder'],
  equipment: ['pump', 'compressor', 'heat_exchanger', 'vessel', 'tank', 'column', 'reactor', 'motor', 'filter'],
  line: ['pipe', 'signal_line', 'pneumatic_line', 'hydraulic_line', 'capillary'],
  text: ['tag_label', 'line_number', 'equipment_label', 'annotation'],
  control_logic: ['control_loop', 'interlock', 'alarm'],
  note: ['annotation', 'legend_item', 'revision_note'],
}

export default function InspectionPanel() {
  const selectedElementId = useDetectionStore((s) => s.selectedElementId)
  const getElementById = useDetectionStore((s) => s.getElementById)
  const updateElement = useDetectionStore((s) => s.updateElement)
  const removeElement = useDetectionStore((s) => s.removeElement)
  const clearSelection = useDetectionStore((s) => s.clearSelection)
  const closeInspection = useViewerStore((s) => s.closeInspection)
  const pidId = useDetectionStore((s) => s.pidId)
  const addCorrection = useCorrectionStore((s) => s.addCorrection)

  const element = selectedElementId ? getElementById(selectedElementId) : null

  const [editTag, setEditTag] = useState('')
  const [editType, setEditType] = useState('')
  const [editSubtype, setEditSubtype] = useState('')
  const [genericFix, setGenericFix] = useState(false)
  const [saving, setSaving] = useState(false)
  const [tightening, setTightening] = useState(false)

  // Reset edit fields when element changes
  useMemo(() => {
    if (element) {
      setEditTag(element.tag || '')
      setEditType(element.type)
      setEditSubtype(element.subtype || '')
      setGenericFix(false)
    }
  }, [selectedElementId])

  if (!element) {
    return (
      <div className="h-full flex items-center justify-center text-slate-400 text-sm px-4 text-center">
        Click an element on the P&ID to inspect it
      </div>
    )
  }

  const color = ELEMENT_COLORS[element.type]
  const hasChanges = editTag !== (element.tag || '') || editType !== element.type || editSubtype !== (element.subtype || '')

  const handleSave = async () => {
    setSaving(true)
    const correctedData = {
      tag: editTag,
      type: editType,
      subtype: editSubtype,
    }

    try {
      await saveCorrection(pidId, {
        detection_id: element.id,
        action: 'edit',
        original_data: { tag: element.tag, type: element.type, subtype: element.subtype },
        corrected_data: correctedData,
      })

      updateElement(element.id, {
        ...correctedData,
        corrected: true,
        corrected_by_human: true,
      })

      addCorrection({ elementId: element.id, action: 'edit', genericFix })
    } catch (err) {
      console.error('Failed to save correction:', err)
    }
    setSaving(false)
  }

  const handleDelete = async () => {
    setSaving(true)
    try {
      await saveCorrection(pidId, {
        detection_id: element.id,
        action: 'delete',
        original_data: { tag: element.tag, type: element.type },
      })
      removeElement(element.id)
      addCorrection({ elementId: element.id, action: 'delete' })
      closeInspection()
    } catch (err) {
      console.error('Failed to delete:', err)
    }
    setSaving(false)
  }

  const handleTighten = async () => {
    setTightening(true)
    try {
      const data = await tightenBbox(pidId, element.id)
      if (data.tightened && data.element) {
        updateElement(element.id, { bbox: data.element.bbox })
      }
    } catch (err) {
      console.error('Failed to tighten bbox:', err)
    }
    setTightening(false)
  }

  return (
    <div className="h-full overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: color }} />
          <h3 className="font-semibold text-slate-800 text-sm">Inspection</h3>
          {element.corrected_by_human && (
            <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
          )}
        </div>
        <button onClick={() => { clearSelection(); closeInspection() }} className="text-slate-400 hover:text-slate-600">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Confidence */}
        <div>
          <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">Confidence</label>
          <div className="flex items-center gap-2 mt-1">
            <div className="flex-1 h-2 bg-slate-200 rounded-full">
              <div
                className="h-2 rounded-full"
                style={{
                  width: `${element.confidence * 100}%`,
                  backgroundColor: element.confidence > 0.8 ? '#10b981' : element.confidence > 0.5 ? '#f59e0b' : '#ef4444',
                }}
              />
            </div>
            <span className="text-sm font-semibold text-slate-700 tabular-nums">
              {Math.round(element.confidence * 100)}%
            </span>
          </div>
        </div>

        {/* Tag */}
        <div>
          <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">Tag / Label</label>
          <input
            value={editTag}
            onChange={(e) => setEditTag(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="e.g., FV-3042"
          />
        </div>

        {/* Type */}
        <div>
          <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">Type</label>
          <select
            value={editType}
            onChange={(e) => { setEditType(e.target.value); setEditSubtype('') }}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            {ELEMENT_TYPES.map((t) => (
              <option key={t} value={t}>{ELEMENT_LABELS[t]}</option>
            ))}
          </select>
        </div>

        {/* Subtype */}
        <div>
          <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">Subtype</label>
          <select
            value={editSubtype}
            onChange={(e) => setEditSubtype(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">— Select —</option>
            {(SUBTYPES[editType] || []).map((st) => (
              <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
            ))}
          </select>
        </div>

        {/* Description */}
        <div>
          <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">Description</label>
          <p className="mt-1 text-sm text-slate-600">{element.description || '—'}</p>
        </div>

        {/* Generic Fix Toggle */}
        {hasChanges && (
          <label className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={genericFix}
              onChange={(e) => setGenericFix(e.target.checked)}
              className="rounded border-amber-300"
            />
            <div>
              <span className="text-sm font-medium text-amber-800">Generic Fix</span>
              <p className="text-xs text-amber-600">Apply to all similar patterns</p>
            </div>
          </label>
        )}

        {/* Tighten Bounding Box */}
        <div>
          <button
            onClick={handleTighten}
            disabled={tightening}
            className="w-full flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-50 text-indigo-700 text-sm font-medium rounded-lg hover:bg-indigo-100 disabled:opacity-50 border border-indigo-200"
          >
            {tightening ? <Loader2 className="w-4 h-4 animate-spin" /> : <Minimize2 className="w-4 h-4" />}
            {tightening ? 'Tightening...' : 'Tighten Bounding Box'}
          </button>
          <p className="text-xs text-slate-400 mt-1 text-center">
            Refit box tightly around the symbol only
          </p>
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-2">
          {hasChanges && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              Save
            </button>
          )}
          <button
            onClick={handleDelete}
            disabled={saving}
            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-red-50 text-red-600 text-sm font-medium rounded-lg hover:bg-red-100 disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            Not an element
          </button>
        </div>
      </div>
    </div>
  )
}
