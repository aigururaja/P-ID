import { useEffect, useRef, useState, useCallback } from 'react'
import OpenSeadragon from 'openseadragon'
import useViewerStore from '../../stores/viewerStore'
import useDetectionStore from '../../stores/detectionStore'
import { addElementByRegion, getTemplates, deleteElements, identifyRegion, saveCustomTemplate, reclassifyElements } from '../../api/client'
import { X, Loader2, RectangleHorizontal, Undo2, ChevronDown } from 'lucide-react'
import ConfirmTypeDialog from './ConfirmTypeDialog'

export default function TemplateSelector() {
  const viewer = useViewerStore((s) => s.viewer)
  const imageWidth = useViewerStore((s) => s.imageWidth)
  const imageHeight = useViewerStore((s) => s.imageHeight)
  const templateSelectMode = useViewerStore((s) => s.templateSelectMode)
  const setTemplateSelectMode = useViewerStore((s) => s.setTemplateSelectMode)

  const pidId = useDetectionStore((s) => s.pidId)
  const addElement = useDetectionStore((s) => s.addElement)
  const removeElement = useDetectionStore((s) => s.removeElement)
  const batchUpdateElements = useDetectionStore((s) => s.batchUpdateElements)

  const [elementType, setElementType] = useState('valve')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)

  // Legend template state
  const [templates, setTemplates] = useState([])
  const [selectedTemplate, setSelectedTemplate] = useState(null)
  const [showDropdown, setShowDropdown] = useState(false)

  // Undo state — track last batch of added element IDs
  const [undoStack, setUndoStack] = useState([]) // array of { ids: string[], templateName: string }

  // Confirm dialog state (two-step flow)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [identifyResult, setIdentifyResult] = useState(null) // { best_match, all_templates }
  const [pendingBbox, setPendingBbox] = useState(null)

  // Refs for imperative DOM elements
  const blockDivRef = useRef(null)
  const drawCanvasRef = useRef(null)
  const drawState = useRef({ drawing: false, startPx: null })
  const loadingRef = useRef(false)
  const elementTypeRef = useRef('valve')
  const selectedTemplateRef = useRef(null)
  const dropdownRef = useRef(null)

  useEffect(() => { loadingRef.current = loading }, [loading])
  useEffect(() => { elementTypeRef.current = elementType }, [elementType])
  useEffect(() => { selectedTemplateRef.current = selectedTemplate }, [selectedTemplate])

  // Fetch legend templates when mode activates
  useEffect(() => {
    if (!templateSelectMode || !pidId) return
    getTemplates(pidId)
      .then((data) => setTemplates(data.templates || []))
      .catch((err) => console.error('Failed to load templates:', err))
  }, [templateSelectMode, pidId])

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!showDropdown) return
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('pointerdown', handler, true)
    return () => document.removeEventListener('pointerdown', handler, true)
  }, [showDropdown])

  // Filter templates by selected element type
  const filteredTemplates = templates.filter((t) => {
    if (elementType === 'valve') return t.category === 'valve'
    if (elementType === 'instrument') return t.category === 'valve' || t.category === 'instrument'
    if (elementType === 'equipment') return t.category === 'equipment'
    return true
  })

  // Convert pixel position (relative to container) to normalized image coords
  const pxToNorm = useCallback((px) => {
    if (!viewer || !imageWidth || !imageHeight) return null
    const containerRect = viewer.container.getBoundingClientRect()
    const webPoint = new OpenSeadragon.Point(
      containerRect.left + px.x,
      containerRect.top + px.y
    )
    const vpPoint = viewer.viewport.windowToViewportCoordinates(webPoint)
    const aspectRatio = imageHeight / imageWidth
    return { x: vpPoint.x, y: vpPoint.y / aspectRatio }
  }, [viewer, imageWidth, imageHeight])

  // Draw rectangle on canvas
  const drawRect = useCallback((canvas, start, end) => {
    if (!canvas || !start || !end) return
    const w = canvas.width
    const h = canvas.height
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, w, h)

    const rx = Math.min(start.x, end.x)
    const ry = Math.min(start.y, end.y)
    const rw = Math.abs(end.x - start.x)
    const rh = Math.abs(end.y - start.y)

    // Dimmed overlay outside selection
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
    ctx.fillRect(0, 0, w, h)
    ctx.clearRect(rx, ry, rw, rh)

    // Solid blue border
    ctx.strokeStyle = '#3B82F6'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 3])
    ctx.strokeRect(rx, ry, rw, rh)

    // Corner handles
    ctx.setLineDash([])
    ctx.fillStyle = '#3B82F6'
    const hs = 8
    for (const [cx, cy] of [[rx, ry], [rx + rw, ry], [rx, ry + rh], [rx + rw, ry + rh]]) {
      ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs)
    }
  }, [])

  // Perform the full-drawing scan with a confirmed template name
  const performFullScan = useCallback(async (bbox, templateName) => {
    setLoading(true)
    setResult(null)
    try {
      const data = await addElementByRegion(pidId, bbox, elementTypeRef.current, null, templateName)
      const count = data.count || 0
      const matchedTemplate = data.matched_template || 'unknown'

      if (count > 0) {
        setResult({ success: true, count, templateName: matchedTemplate })
        const addedIds = []
        for (const elem of data.elements) {
          addElement(elem)
          addedIds.push(elem.id)
        }
        setUndoStack((prev) => [...prev, { ids: addedIds, templateName: matchedTemplate }])
      } else if (matchedTemplate && matchedTemplate !== 'unknown') {
        setResult({ success: false, error: `Matched "${matchedTemplate}" but all instances already detected.` })
      } else {
        setResult({ success: false, error: data.message || 'No matching legend template found in this area.' })
      }
    } catch (err) {
      console.error('Add element failed:', err)
      setResult({ success: false, error: err.response?.data?.detail || err.message || 'Failed' })
    } finally {
      setLoading(false)
    }
  }, [pidId, addElement])

  // Submit bbox — two-step flow: identify first, then show dialog
  const submitBbox = useCallback(async (startPx, endPx) => {
    if (!viewer || !pidId) return
    const normStart = pxToNorm(startPx)
    const normEnd = pxToNorm(endPx)
    if (!normStart || !normEnd) return

    const x1 = Math.min(normStart.x, normEnd.x)
    const y1 = Math.min(normStart.y, normEnd.y)
    const x2 = Math.max(normStart.x, normEnd.x)
    const y2 = Math.max(normStart.y, normEnd.y)
    const w = x2 - x1
    const h = y2 - y1
    if (w < 0.003 || h < 0.003) return

    const bbox = { x: x1, y: y1, w, h }

    // If user pre-selected a specific template from the dropdown, skip dialog
    const tmpl = selectedTemplateRef.current
    if (tmpl) {
      await performFullScan(bbox, tmpl.name)
      return
    }

    // Phase 1: Fast identify — show confirmation dialog
    setLoading(true)
    setResult(null)
    try {
      const data = await identifyRegion(pidId, bbox, elementTypeRef.current)
      setIdentifyResult(data)
      setPendingBbox(bbox)
      setShowConfirmDialog(true)
    } catch (err) {
      console.error('Identify region failed:', err)
      setResult({ success: false, error: 'Failed to identify region: ' + (err.response?.data?.detail || err.message || 'Unknown error') })
    } finally {
      setLoading(false)
    }
  }, [viewer, pidId, pxToNorm, performFullScan])

  // Dialog callback: user confirmed a template (Yes or picked from list)
  const handleDialogConfirm = useCallback(async (templateName, markAll) => {
    setShowConfirmDialog(false)
    if (!pendingBbox) return

    await performFullScan(pendingBbox, templateName)

    // If "mark all others" checked and the original match was wrong, reclassify
    if (markAll && identifyResult?.best_match && identifyResult.best_match.name !== templateName) {
      try {
        const rResult = await reclassifyElements(pidId, identifyResult.best_match.subtype, templateName)
        if (rResult.updated_elements?.length > 0) {
          batchUpdateElements(rResult.updated_elements)
          setResult((prev) => prev ? {
            ...prev,
            reclassified: rResult.reclassified_count,
          } : prev)
        }
      } catch (err) {
        console.error('Reclassify failed:', err)
      }
    }

    setPendingBbox(null)
    setIdentifyResult(null)
  }, [pendingBbox, identifyResult, pidId, performFullScan, batchUpdateElements])

  // Dialog callback: user entered a custom "Other" type
  const handleDialogCustom = useCallback(async (customName, category) => {
    setShowConfirmDialog(false)
    if (!pendingBbox || !pidId) return

    setLoading(true)
    try {
      await saveCustomTemplate(pidId, pendingBbox, customName, category)
      await performFullScan(pendingBbox, customName)
    } catch (err) {
      console.error('Custom template failed:', err)
      setResult({ success: false, error: 'Failed to save custom template: ' + (err.response?.data?.detail || err.message || '') })
      setLoading(false)
    }

    setPendingBbox(null)
    setIdentifyResult(null)
  }, [pendingBbox, pidId, performFullScan])

  // Dialog callback: user cancelled
  const handleDialogCancel = useCallback(() => {
    setShowConfirmDialog(false)
    setPendingBbox(null)
    setIdentifyResult(null)
  }, [])

  // Undo last added batch
  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0 || !pidId) return
    const lastBatch = undoStack[undoStack.length - 1]
    setLoading(true)
    try {
      await deleteElements(pidId, lastBatch.ids)
      // Remove from frontend store
      for (const id of lastBatch.ids) removeElement(id)
      setUndoStack((prev) => prev.slice(0, -1))
      setResult({
        success: true,
        count: lastBatch.ids.length,
        templateName: lastBatch.templateName,
        undone: true,
      })
    } catch (err) {
      console.error('Undo failed:', err)
      setResult({ success: false, error: 'Undo failed: ' + (err.message || 'Unknown error') })
    } finally {
      setLoading(false)
    }
  }, [undoStack, pidId, removeElement])

  // ======================================================================
  // CORE: Imperatively create blocking div + canvas INSIDE viewer.container
  // This guarantees they sit on top of OSD's internal canvas elements.
  // ======================================================================
  useEffect(() => {
    if (!templateSelectMode || !viewer) return

    const container = viewer.container

    // Disable OSD mouse handling
    viewer.setMouseNavEnabled(false)
    viewer.innerTracker.setTracking(false)

    // Create blocking div — appended directly into viewer.container
    const blockDiv = document.createElement('div')
    blockDiv.style.cssText = `
      position: absolute;
      top: 0; left: 0; width: 100%; height: 100%;
      z-index: 9999;
      cursor: crosshair;
      background: rgba(0, 100, 255, 0.03);
      touch-action: none;
    `
    container.appendChild(blockDiv)
    blockDivRef.current = blockDiv

    // Create drawing canvas — also inside viewer.container
    const canvas = document.createElement('canvas')
    canvas.style.cssText = `
      position: absolute;
      top: 0; left: 0; width: 100%; height: 100%;
      z-index: 10000;
      pointer-events: none;
    `
    canvas.width = container.clientWidth
    canvas.height = container.clientHeight
    container.appendChild(canvas)
    drawCanvasRef.current = canvas

    // Pointer event handlers
    const getPos = (e) => {
      const rect = blockDiv.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }

    const onDown = (e) => {
      if (loadingRef.current || e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      blockDiv.setPointerCapture(e.pointerId)
      drawState.current = { drawing: true, startPx: getPos(e) }
      // Resize canvas to match current container size
      canvas.width = container.clientWidth
      canvas.height = container.clientHeight
    }

    const onMove = (e) => {
      if (!drawState.current.drawing) return
      e.preventDefault()
      e.stopPropagation()
      const pos = getPos(e)
      drawRect(canvas, drawState.current.startPx, pos)
    }

    const onUp = (e) => {
      if (!drawState.current.drawing) return
      e.preventDefault()
      e.stopPropagation()
      const endPos = getPos(e)
      const startPos = drawState.current.startPx
      drawState.current = { drawing: false, startPx: null }

      // Clear canvas
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      if (startPos) submitBbox(startPos, endPos)
    }

    blockDiv.addEventListener('pointerdown', onDown)
    blockDiv.addEventListener('pointermove', onMove)
    blockDiv.addEventListener('pointerup', onUp)

    // Cleanup: remove DOM elements and restore OSD
    return () => {
      blockDiv.removeEventListener('pointerdown', onDown)
      blockDiv.removeEventListener('pointermove', onMove)
      blockDiv.removeEventListener('pointerup', onUp)
      if (container.contains(blockDiv)) container.removeChild(blockDiv)
      if (container.contains(canvas)) container.removeChild(canvas)
      blockDivRef.current = null
      drawCanvasRef.current = null
      drawState.current = { drawing: false, startPx: null }
      viewer.setMouseNavEnabled(true)
      viewer.innerTracker.setTracking(true)
    }
  }, [templateSelectMode, viewer, drawRect, submitBbox])

  const handleDone = () => {
    setResult(null)
    setUndoStack([])
    setSelectedTemplate(null)
    setTemplateSelectMode(false)
  }

  if (!templateSelectMode) return null

  // Only the UI chrome (banner, loading, toast) is rendered via React.
  // The blocking div + drawing canvas are created imperatively above.
  return (
    <>
      {/* Top banner with type selector + template picker */}
      <div
        style={{
          position: 'fixed',
          top: 60,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 10001,
          background: '#1e293b',
          color: 'white',
          padding: '10px 16px',
          borderRadius: 8,
          boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 14,
          flexWrap: 'wrap',
          maxWidth: 700,
        }}
      >
        <RectangleHorizontal style={{ width: 16, height: 16, color: '#60a5fa', flexShrink: 0 }} />
        <span style={{ fontWeight: 600 }}>Add Element:</span>

        {/* Type selector pills */}
        <div style={{ display: 'flex', gap: 4 }}>
          {['valve', 'instrument', 'equipment'].map((t) => (
            <button
              key={t}
              onClick={(e) => {
                e.stopPropagation()
                setElementType(t)
                setSelectedTemplate(null)
              }}
              style={{
                padding: '4px 10px',
                borderRadius: 4,
                fontSize: 12,
                fontWeight: 500,
                border: 'none',
                cursor: 'pointer',
                background: elementType === t ? '#3b82f6' : '#334155',
                color: elementType === t ? 'white' : '#cbd5e1',
              }}
            >
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {/* Template dropdown */}
        <div style={{ position: 'relative' }} ref={dropdownRef}>
          <button
            onClick={(e) => { e.stopPropagation(); setShowDropdown(!showDropdown) }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 10px',
              borderRadius: 4,
              fontSize: 12,
              fontWeight: 500,
              border: '1px solid #475569',
              cursor: 'pointer',
              background: selectedTemplate ? '#059669' : '#334155',
              color: selectedTemplate ? 'white' : '#cbd5e1',
              maxWidth: 180,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {selectedTemplate ? selectedTemplate.name : 'Auto-match'}
            </span>
            <ChevronDown style={{ width: 12, height: 12, flexShrink: 0 }} />
          </button>

          {showDropdown && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                marginTop: 4,
                background: '#1e293b',
                border: '1px solid #475569',
                borderRadius: 6,
                boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                maxHeight: 280,
                overflowY: 'auto',
                minWidth: 220,
                zIndex: 10002,
              }}
            >
              {/* Auto-match option */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setSelectedTemplate(null)
                  setShowDropdown(false)
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  padding: '8px 12px',
                  background: !selectedTemplate ? '#334155' : 'transparent',
                  border: 'none',
                  borderBottom: '1px solid #334155',
                  color: '#e2e8f0',
                  fontSize: 12,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 600 }}>Auto-match</div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  Detect template automatically from drawn area
                </div>
              </button>

              {filteredTemplates.length === 0 && (
                <div style={{ padding: '8px 12px', color: '#64748b', fontSize: 12, fontStyle: 'italic' }}>
                  No templates for this type
                </div>
              )}

              {filteredTemplates.map((t) => (
                <button
                  key={t.name}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedTemplate(t)
                    setShowDropdown(false)
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: '8px 12px',
                    background: selectedTemplate?.name === t.name ? '#334155' : 'transparent',
                    border: 'none',
                    borderBottom: '1px solid #1a2332',
                    color: '#e2e8f0',
                    fontSize: 12,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#334155' }}
                  onMouseLeave={(e) => {
                    if (selectedTemplate?.name !== t.name) e.currentTarget.style.background = 'transparent'
                  }}
                >
                  <div style={{ fontWeight: 500 }}>{t.name}</div>
                  {t.description && (
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>{t.description}</div>
                  )}
                  {t.tag_prefix && (
                    <span style={{
                      display: 'inline-block', marginTop: 2, padding: '1px 4px',
                      background: '#475569', borderRadius: 3, fontSize: 10, color: '#cbd5e1',
                    }}>
                      {t.tag_prefix}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Undo button */}
        {undoStack.length > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); handleUndo() }}
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 10px',
              borderRadius: 4,
              fontSize: 12,
              fontWeight: 500,
              border: '1px solid #f59e0b',
              cursor: loading ? 'not-allowed' : 'pointer',
              background: '#78350f',
              color: '#fcd34d',
              opacity: loading ? 0.5 : 1,
            }}
            title={`Undo: remove ${undoStack[undoStack.length - 1].ids.length} "${undoStack[undoStack.length - 1].templateName}" detection(s)`}
          >
            <Undo2 style={{ width: 12, height: 12 }} />
            Undo
          </button>
        )}

        <span style={{ color: '#94a3b8', fontSize: 12 }}>Draw box around symbol</span>

        <button
          onClick={handleDone}
          style={{
            marginLeft: 4, padding: 4, background: 'none', border: 'none',
            cursor: 'pointer', color: 'white', borderRadius: 4,
          }}
          title="Exit add mode"
        >
          <X style={{ width: 16, height: 16 }} />
        </button>
      </div>

      {/* Loading indicator */}
      {loading && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10001,
            background: 'white',
            padding: '12px 16px',
            borderRadius: 8,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 14,
            color: '#475569',
          }}
        >
          <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite', color: '#3b82f6' }} />
          {showConfirmDialog ? 'Identifying...' : 'Scanning drawing...'}
        </div>
      )}

      {/* Result toast */}
      {result && !loading && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10001,
            padding: '12px 16px',
            borderRadius: 8,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            maxWidth: 400,
            fontSize: 14,
            background: result.success ? (result.undone ? '#fffbeb' : '#f0fdf4') : '#fef2f2',
            color: result.success ? (result.undone ? '#92400e' : '#166534') : '#991b1b',
            border: `1px solid ${result.success ? (result.undone ? '#fde68a' : '#bbf7d0') : '#fecaca'}`,
          }}
        >
          {result.undone ? (
            <div>
              <span style={{ fontWeight: 600 }}>
                Undone: removed {result.count} &quot;{result.templateName}&quot;
              </span>
              <span> detection{result.count !== 1 ? 's' : ''}</span>
            </div>
          ) : result.success ? (
            <div>
              <span style={{ fontWeight: 600 }}>
                Added {result.count} new &quot;{result.templateName}&quot;
              </span>
              <span> detection{result.count !== 1 ? 's' : ''}</span>
              {result.reclassified > 0 && (
                <div style={{ fontSize: 12, marginTop: 4, color: '#1d4ed8' }}>
                  + Reclassified {result.reclassified} existing detection{result.reclassified !== 1 ? 's' : ''}
                </div>
              )}
              <p style={{ fontSize: 11, marginTop: 4, opacity: 0.75 }}>
                Draw another box, or press Undo to revert.
              </p>
            </div>
          ) : (
            <div>
              <span style={{ fontWeight: 500 }}>{result.error}</span>
              <p style={{ fontSize: 11, marginTop: 4, opacity: 0.75 }}>
                Try selecting a specific template from the dropdown.
              </p>
            </div>
          )}
          <button
            onClick={() => setResult(null)}
            style={{
              position: 'absolute', top: 4, right: 4, padding: 4,
              background: 'none', border: 'none', cursor: 'pointer',
            }}
          >
            <X style={{ width: 12, height: 12 }} />
          </button>
        </div>
      )}

      {/* Confirm type dialog (two-step flow) */}
      {showConfirmDialog && identifyResult && (
        <ConfirmTypeDialog
          bestMatch={identifyResult.best_match}
          allTemplates={identifyResult.all_templates}
          elementType={elementType}
          onConfirm={handleDialogConfirm}
          onCustom={handleDialogCustom}
          onCancel={handleDialogCancel}
        />
      )}
    </>
  )
}
