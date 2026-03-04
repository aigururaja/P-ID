import { useState, useRef, useEffect } from 'react'
import { Check, X, ChevronDown, Search, Plus } from 'lucide-react'

/**
 * Modal dialog shown after user draws a bounding box in template-select mode.
 * Phase 1: Confirm auto-matched template ("Is this a Gate Valve?")
 * Phase 2: Pick correct template from list, or enter custom "Other" type.
 */
export default function ConfirmTypeDialog({
  bestMatch,       // { name, category, subtype, tag_prefix, score, thumbnail_url } | null
  allTemplates,    // [{ name, category, subtype, tag_prefix, thumbnail_url, width, height }]
  elementType,     // current filter: "valve" | "instrument" | "equipment"
  onConfirm,       // (templateName: string, markAll: boolean) => void
  onCustom,        // (customName: string, category: string) => void
  onCancel,        // () => void
}) {
  const [phase, setPhase] = useState(bestMatch && bestMatch.score >= 0.25 ? 'confirm' : 'pick')
  const [selected, setSelected] = useState(null)
  const [otherName, setOtherName] = useState('')
  const [otherCategory, setOtherCategory] = useState(elementType || 'valve')
  const [useOther, setUseOther] = useState(false)
  const [markAllOthers, setMarkAllOthers] = useState(false)
  const [filter, setFilter] = useState('')
  const otherInputRef = useRef(null)
  const dialogRef = useRef(null)

  // Focus other input when toggled
  useEffect(() => {
    if (useOther && otherInputRef.current) {
      otherInputRef.current.focus()
    }
  }, [useOther])

  // Close on Escape
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onCancel])

  const filteredTemplates = allTemplates.filter((t) => {
    if (filter) {
      return t.name.toLowerCase().includes(filter.toLowerCase())
    }
    return true
  })

  const handleConfirmYes = () => {
    if (bestMatch) onConfirm(bestMatch.name, false)
  }

  const handleConfirmNo = () => {
    setPhase('pick')
  }

  const handlePickConfirm = () => {
    if (useOther && otherName.trim()) {
      onCustom(otherName.trim(), otherCategory)
    } else if (selected) {
      onConfirm(selected.name, markAllOthers)
    }
  }

  const canConfirmPick = (useOther && otherName.trim()) || selected

  // --- Phase 1: Confirm auto-match ---
  if (phase === 'confirm' && bestMatch) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 10003,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.5)',
      }}>
        <div style={{
          background: '#1e293b', borderRadius: 12, padding: 24,
          minWidth: 360, maxWidth: 440, color: '#fff',
          boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        }}>
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>
            Is this a "{bestMatch.name}"?
          </div>

          <div style={{
            display: 'flex', alignItems: 'center', gap: 16,
            background: '#0f172a', borderRadius: 8, padding: 12, marginBottom: 8,
          }}>
            {bestMatch.thumbnail_url && (
              <img
                src={bestMatch.thumbnail_url}
                alt={bestMatch.name}
                style={{
                  width: 64, height: 48, objectFit: 'contain',
                  background: '#fff', borderRadius: 4, padding: 4,
                }}
              />
            )}
            <div>
              <div style={{ fontWeight: 600 }}>{bestMatch.name}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                {bestMatch.category} &middot; {bestMatch.tag_prefix} &middot; Score: {Math.round(bestMatch.score * 100)}%
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button
              onClick={handleConfirmYes}
              style={{
                flex: 1, padding: '10px 16px', borderRadius: 8, border: 'none',
                background: '#22c55e', color: '#fff', fontWeight: 600,
                cursor: 'pointer', fontSize: 14,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              }}
            >
              <Check size={16} /> Yes, correct
            </button>
            <button
              onClick={handleConfirmNo}
              style={{
                flex: 1, padding: '10px 16px', borderRadius: 8, border: 'none',
                background: '#3b82f6', color: '#fff', fontWeight: 600,
                cursor: 'pointer', fontSize: 14,
              }}
            >
              No, pick type
            </button>
            <button
              onClick={onCancel}
              style={{
                padding: '10px 12px', borderRadius: 8, border: 'none',
                background: '#334155', color: '#94a3b8', cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  // --- Phase 2: Pick from template list ---
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 10003,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.5)',
    }}>
      <div ref={dialogRef} style={{
        background: '#1e293b', borderRadius: 12, padding: 24,
        minWidth: 400, maxWidth: 500, color: '#fff',
        boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        maxHeight: '80vh', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>
          Select the correct type
        </div>

        {/* Search filter */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: '#0f172a', borderRadius: 8, padding: '6px 10px',
          marginBottom: 12,
        }}>
          <Search size={14} style={{ color: '#64748b' }} />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter templates..."
            style={{
              flex: 1, background: 'transparent', border: 'none', outline: 'none',
              color: '#fff', fontSize: 13,
            }}
          />
        </div>

        {/* Template list */}
        <div style={{
          flex: 1, overflowY: 'auto', maxHeight: 320,
          display: 'flex', flexDirection: 'column', gap: 4,
          marginBottom: 12,
        }}>
          {filteredTemplates.map((t) => (
            <button
              key={t.name}
              onClick={() => { setSelected(t); setUseOther(false) }}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '8px 10px', borderRadius: 6, border: 'none',
                background: selected?.name === t.name ? '#1d4ed8' : '#0f172a',
                color: '#fff', cursor: 'pointer', textAlign: 'left',
                transition: 'background 0.15s',
              }}
            >
              {t.thumbnail_url && (
                <img
                  src={t.thumbnail_url}
                  alt={t.name}
                  style={{
                    width: 40, height: 28, objectFit: 'contain',
                    background: '#fff', borderRadius: 3, padding: 2, flexShrink: 0,
                  }}
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {t.name}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  {t.category} &middot; {t.tag_prefix}
                </div>
              </div>
              {selected?.name === t.name && <Check size={14} style={{ color: '#22c55e', flexShrink: 0 }} />}
            </button>
          ))}

          {/* Other option */}
          <button
            onClick={() => { setUseOther(true); setSelected(null) }}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '8px 10px', borderRadius: 6, border: useOther ? '1px solid #3b82f6' : '1px dashed #475569',
              background: useOther ? '#1e3a5f' : 'transparent',
              color: '#fff', cursor: 'pointer', textAlign: 'left',
              marginTop: 4,
            }}
          >
            <Plus size={16} style={{ color: '#3b82f6', flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 500 }}>Other (new type)</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>Define a custom type not in the legend</div>
            </div>
          </button>

          {useOther && (
            <div style={{
              padding: '10px 12px', background: '#0f172a', borderRadius: 6,
              display: 'flex', flexDirection: 'column', gap: 8,
            }}>
              <input
                ref={otherInputRef}
                type="text"
                value={otherName}
                onChange={(e) => setOtherName(e.target.value)}
                placeholder="Enter type name (e.g., Butterfly Valve)"
                style={{
                  width: '100%', padding: '8px 10px', borderRadius: 6,
                  border: '1px solid #334155', background: '#1e293b',
                  color: '#fff', fontSize: 13, outline: 'none',
                  boxSizing: 'border-box',
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && otherName.trim()) handlePickConfirm()
                }}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                {['valve', 'equipment', 'instrument'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setOtherCategory(cat)}
                    style={{
                      padding: '4px 10px', borderRadius: 4, border: 'none',
                      background: otherCategory === cat ? '#3b82f6' : '#334155',
                      color: '#fff', fontSize: 12, cursor: 'pointer',
                      textTransform: 'capitalize',
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Mark all others checkbox — only when correcting a wrong match */}
        {bestMatch && !useOther && selected && selected.name !== bestMatch.name && (
          <label style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 10px', background: '#0f172a', borderRadius: 6,
            marginBottom: 12, cursor: 'pointer', fontSize: 13,
          }}>
            <input
              type="checkbox"
              checked={markAllOthers}
              onChange={(e) => setMarkAllOthers(e.target.checked)}
              style={{ accentColor: '#3b82f6' }}
            />
            Apply to all existing "{bestMatch.name}" detections
          </label>
        )}

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={handlePickConfirm}
            disabled={!canConfirmPick}
            style={{
              flex: 1, padding: '10px 16px', borderRadius: 8, border: 'none',
              background: canConfirmPick ? '#22c55e' : '#334155',
              color: canConfirmPick ? '#fff' : '#64748b',
              fontWeight: 600, cursor: canConfirmPick ? 'pointer' : 'not-allowed',
              fontSize: 14,
            }}
          >
            Confirm
          </button>
          <button
            onClick={onCancel}
            style={{
              padding: '10px 16px', borderRadius: 8, border: 'none',
              background: '#334155', color: '#94a3b8', cursor: 'pointer', fontSize: 14,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
