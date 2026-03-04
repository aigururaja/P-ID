import { useEffect, useRef, useCallback } from 'react'
import OpenSeadragon from 'openseadragon'
import useDetectionStore from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

export default function HeatmapOverlay() {
  const canvasRef = useRef(null)
  const viewer = useViewerStore((s) => s.viewer)
  const showHeatmap = useViewerStore((s) => s.showHeatmap)
  const allElements = useDetectionStore((s) => s.allElements)
  const imageWidth = useViewerStore((s) => s.imageWidth)
  const imageHeight = useViewerStore((s) => s.imageHeight)

  const drawHeatmap = useCallback(() => {
    if (!canvasRef.current || !viewer || !showHeatmap) return
    const canvas = canvasRef.current
    const container = viewer.element
    canvas.width = container.clientWidth
    canvas.height = container.clientHeight

    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    if (!imageWidth || !imageHeight) return
    const aspectRatio = imageHeight / imageWidth

    for (const elem of allElements) {
      const centerX = elem.bbox.x + elem.bbox.w / 2
      const centerY = (elem.bbox.y + elem.bbox.h / 2) * aspectRatio

      const viewportPoint = new OpenSeadragon.Point(centerX, centerY)
      const pixelPoint = viewer.viewport.viewportToViewerElementCoordinates(viewportPoint)

      const topLeft = viewer.viewport.viewportToViewerElementCoordinates(
        new OpenSeadragon.Point(elem.bbox.x, elem.bbox.y * aspectRatio)
      )
      const bottomRight = viewer.viewport.viewportToViewerElementCoordinates(
        new OpenSeadragon.Point(
          elem.bbox.x + elem.bbox.w,
          (elem.bbox.y + elem.bbox.h) * aspectRatio
        )
      )
      const radius = Math.max(15, Math.max(bottomRight.x - topLeft.x, bottomRight.y - topLeft.y) / 2)

      // Color by confidence: green (high) -> yellow (mid) -> red (low)
      const c = elem.confidence
      const r = c < 0.5 ? 255 : Math.round(255 * (1 - c) * 2)
      const g = c > 0.5 ? 255 : Math.round(255 * c * 2)

      const gradient = ctx.createRadialGradient(
        pixelPoint.x, pixelPoint.y, 0,
        pixelPoint.x, pixelPoint.y, radius
      )
      gradient.addColorStop(0, `rgba(${r}, ${g}, 0, 0.4)`)
      gradient.addColorStop(1, `rgba(${r}, ${g}, 0, 0)`)

      ctx.beginPath()
      ctx.arc(pixelPoint.x, pixelPoint.y, radius, 0, Math.PI * 2)
      ctx.fillStyle = gradient
      ctx.fill()
    }
  }, [viewer, showHeatmap, allElements, imageWidth, imageHeight])

  useEffect(() => {
    if (!viewer || !showHeatmap) return

    drawHeatmap()
    const handler = () => drawHeatmap()
    viewer.addHandler('viewport-change', handler)
    viewer.addHandler('animation', handler)

    return () => {
      viewer.removeHandler('viewport-change', handler)
      viewer.removeHandler('animation', handler)
    }
  }, [viewer, showHeatmap, drawHeatmap])

  if (!showHeatmap) return null

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-none z-10"
      style={{ mixBlendMode: 'multiply' }}
    />
  )
}
