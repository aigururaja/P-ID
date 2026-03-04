import { useEffect, useRef, useCallback } from 'react'
import OpenSeadragon from 'openseadragon'
import useDetectionStore, { ELEMENT_COLORS } from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

export default function OverlayRenderer({ viewer }) {
  const overlaysRef = useRef(new Map())
  const getFilteredElements = useDetectionStore((s) => s.getFilteredElements)
  const selectedElementId = useDetectionStore((s) => s.selectedElementId)
  const highlightedElementIds = useDetectionStore((s) => s.highlightedElementIds)
  const selectElement = useDetectionStore((s) => s.selectElement)
  const zoomLevel = useViewerStore((s) => s.zoomLevel)
  const openInspection = useViewerStore((s) => s.openInspection)
  const imageWidth = useViewerStore((s) => s.imageWidth)
  const imageHeight = useViewerStore((s) => s.imageHeight)

  // Subscribe to store changes to trigger re-render
  const allElements = useDetectionStore((s) => s.allElements)
  const confidenceThreshold = useDetectionStore((s) => s.confidenceThreshold)
  const typeVisibility = useDetectionStore((s) => s.typeVisibility)

  const updateOverlays = useCallback(() => {
    if (!viewer || !viewer.world.getItemCount()) return
    if (!imageWidth || !imageHeight) return

    // OpenSeadragon viewport: x is 0-1, y is 0 to (height/width)
    const aspectRatio = imageHeight / imageWidth

    const elements = getFilteredElements()
    const currentIds = new Set(elements.map((e) => e.id))
    const existingOverlays = overlaysRef.current

    // Remove overlays no longer visible
    for (const [id, el] of existingOverlays) {
      if (!currentIds.has(id)) {
        viewer.removeOverlay(el)
        existingOverlays.delete(id)
      }
    }

    // Add/update overlays
    const MANUAL_COLOR = '#FF00FF' // magenta for manually added elements
    for (const elem of elements) {
      const { id, type, bbox, tag, confidence, description } = elem
      const isManual = description && description.includes('(added manually)')
      const color = isManual ? MANUAL_COLOR : (ELEMENT_COLORS[type] || '#95A5A6')
      const isSelected = id === selectedElementId
      const isHighlighted = highlightedElementIds.includes(id)
      const angle = bbox.angle || 0

      // Convert from normalized (0-1, 0-1) to OSD viewport coords (0-1, 0-aspectRatio)
      const vx = bbox.x
      const vy = bbox.y * aspectRatio
      const vw = bbox.w
      const vh = bbox.h * aspectRatio

      if (existingOverlays.has(id)) {
        // Update existing overlay styles
        const el = existingOverlays.get(id)
        el.style.borderColor = color
        el.style.borderWidth = isSelected ? '3px' : '2px'
        el.style.borderStyle = isManual ? 'dashed' : 'solid'
        el.style.backgroundColor = `${color}${isSelected ? '40' : '1A'}`
        el.style.boxShadow = isHighlighted ? `0 0 8px 3px ${color}` : 'none'
        if (angle) {
          el.style.transform = `rotate(${angle}deg)`
          el.style.transformOrigin = 'center center'
        }

        const label = el.querySelector('.tag-label')
        if (label) {
          label.style.display = zoomLevel > 2 && tag ? 'block' : 'none'
          // Counter-rotate label so text stays upright
          if (angle) label.style.transform = `rotate(${-angle}deg)`
        }
      } else {
        // Create new overlay element
        const el = document.createElement('div')
        el.className = 'detection-overlay'
        el.style.border = `${isSelected ? 3 : 2}px ${isManual ? 'dashed' : 'solid'} ${color}`
        el.style.backgroundColor = `${color}${isSelected ? '40' : '1A'}`
        el.style.cursor = 'pointer'
        el.style.boxSizing = 'border-box'
        el.style.borderRadius = '2px'
        if (angle) {
          el.style.transform = `rotate(${angle}deg)`
          el.style.transformOrigin = 'center center'
        }
        if (isHighlighted) {
          el.classList.add('pulse-element')
        }

        // Tag label
        if (tag) {
          const label = document.createElement('div')
          label.className = 'tag-label'
          label.textContent = tag
          label.style.cssText = `
            position: absolute; top: -18px; left: 0; font-size: 10px;
            font-weight: 600; color: ${color}; white-space: nowrap;
            background: rgba(255,255,255,0.9); padding: 1px 3px;
            border-radius: 2px; pointer-events: none;
            display: ${zoomLevel > 2 ? 'block' : 'none'};
            ${angle ? `transform: rotate(${-angle}deg);` : ''}
          `
          el.appendChild(label)
        }

        el.title = `${tag || type} (${Math.round(confidence * 100)}%)`

        el.addEventListener('click', (e) => {
          e.stopPropagation()
          selectElement(id)
          openInspection()
        })

        el.addEventListener('mouseenter', () => {
          el.style.borderWidth = '3px'
          el.style.backgroundColor = `${color}40`
        })
        el.addEventListener('mouseleave', () => {
          if (id !== selectedElementId) {
            el.style.borderWidth = '2px'
            el.style.backgroundColor = `${color}1A`
          }
        })

        // Add overlay with OSD viewport coordinates
        const rect = new OpenSeadragon.Rect(vx, vy, vw, vh)
        viewer.addOverlay({ element: el, location: rect })
        existingOverlays.set(id, el)
      }
    }
  }, [viewer, getFilteredElements, selectedElementId, highlightedElementIds, zoomLevel, selectElement, openInspection, imageWidth, imageHeight])

  // Update overlays on store changes
  useEffect(() => {
    updateOverlays()
  }, [allElements, confidenceThreshold, typeVisibility, selectedElementId, highlightedElementIds, zoomLevel, updateOverlays])

  // Update on viewport changes
  useEffect(() => {
    if (!viewer) return
    const handler = () => updateOverlays()
    viewer.addHandler('viewport-change', handler)
    viewer.addHandler('open', handler)
    return () => {
      viewer.removeHandler('viewport-change', handler)
      viewer.removeHandler('open', handler)
    }
  }, [viewer, updateOverlays])

  return null
}
