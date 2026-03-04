import { useEffect, useRef, useState } from 'react'
import OpenSeadragon from 'openseadragon'
import useViewerStore from '../../stores/viewerStore'
import OverlayRenderer from './OverlayRenderer'
import HeatmapOverlay from './HeatmapOverlay'
import TemplateSelector from './TemplateSelector'

export default function PidViewer({ tilesUrl }) {
  const containerRef = useRef(null)
  const [viewerReady, setViewerReady] = useState(false)
  const setViewer = useViewerStore((s) => s.setViewer)
  const setZoomLevel = useViewerStore((s) => s.setZoomLevel)
  const setImageDimensions = useViewerStore((s) => s.setImageDimensions)
  const viewer = useViewerStore((s) => s.viewer)

  useEffect(() => {
    if (!containerRef.current || !tilesUrl) return

    const osd = OpenSeadragon({
      element: containerRef.current,
      tileSources: tilesUrl,
      prefixUrl: '',
      showNavigator: true,
      navigatorPosition: 'BOTTOM_RIGHT',
      navigatorSizeRatio: 0.15,
      navigatorAutoFade: false,
      showNavigationControl: false,
      minZoomLevel: 0.5,
      maxZoomLevel: 20,
      visibilityRatio: 0.8,
      constrainDuringPan: true,
      animationTime: 0.3,
      springStiffness: 10,
      gestureSettingsMouse: { clickToZoom: false },
      crossOriginPolicy: 'Anonymous',
    })

    setViewer(osd)

    osd.addHandler('zoom', (e) => {
      setZoomLevel(e.zoom)
    })

    osd.addHandler('open', () => {
      const tiledImage = osd.world.getItemAt(0)
      if (tiledImage) {
        const size = tiledImage.getContentSize()
        setImageDimensions(size.x, size.y)
      }
      setViewerReady(true)
    })

    return () => {
      osd.destroy()
      setViewer(null)
      setViewerReady(false)
    }
  }, [tilesUrl, setViewer, setZoomLevel, setImageDimensions])

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="osd-container" />
      {viewerReady && viewer && <OverlayRenderer viewer={viewer} />}
      {viewerReady && viewer && <HeatmapOverlay />}
      {viewerReady && viewer && <TemplateSelector />}
    </div>
  )
}
