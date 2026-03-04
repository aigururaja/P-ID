import { useEffect, useState } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import PidViewer from '../components/viewer/PidViewer'
import AccuracySlider from '../components/controls/AccuracySlider'
import TypeToggles from '../components/controls/TypeToggles'
import TagSearch from '../components/controls/TagSearch'
import ViewerToolbar from '../components/controls/ViewerToolbar'
import InspectionPanel from '../components/panels/InspectionPanel'
import QueryPanel from '../components/panels/QueryPanel'
import InventoryTable from '../components/panels/InventoryTable'
import ListExport from '../components/panels/ListExport'
import CorrectionPanel from '../components/correction/CorrectionPanel'
import ThreePointView from '../components/comparison/ThreePointView'
import useDetectionStore from '../stores/detectionStore'
import useViewerStore from '../stores/viewerStore'
import { getDetections, getStatus, getTilesUrl, getDemoTilesUrl, getDemoDetections } from '../api/client'

export default function ViewerPage() {
  const { pidId } = useParams()
  const [searchParams] = useSearchParams()
  const isDemo = searchParams.get('demo') === 'true'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tilesUrl, setTilesUrl] = useState('')

  const setElements = useDetectionStore((s) => s.setElements)
  const showInspection = useViewerStore((s) => s.showInspection)
  const showQuery = useViewerStore((s) => s.showQuery)
  const showInventory = useViewerStore((s) => s.showInventory)
  const showExport = useViewerStore((s) => s.showExport)
  const showComparison = useViewerStore((s) => s.showComparison)

  // Determine which right panel to show
  const rightPanel = showQuery ? 'query' :
    showInventory ? 'inventory' :
    showExport ? 'export' :
    showInspection ? 'inspection' : null

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      try {
        if (isDemo) {
          // Load demo data
          setTilesUrl(getDemoTilesUrl(pidId))
          const data = await getDemoDetections(pidId)
          if (!cancelled) {
            setElements(data.elements, pidId)
            setLoading(false)
          }
        } else {
          // Wait for processing to complete, then load
          const checkReady = async () => {
            const status = await getStatus(pidId)
            if (status.status === 'complete') {
              setTilesUrl(getTilesUrl(pidId))
              const data = await getDetections(pidId)
              if (!cancelled) {
                setElements(data.elements, pidId)
                setLoading(false)
              }
            } else if (status.status === 'error') {
              if (!cancelled) {
                setError(status.message)
                setLoading(false)
              }
            } else {
              // Still processing — poll
              setTimeout(checkReady, 2000)
            }
          }
          await checkReady()
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.detail || 'Failed to load P&ID')
          setLoading(false)
        }
      }
    }

    loadData()
    return () => { cancelled = true }
  }, [pidId, isDemo, setElements])

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-900 text-white">
        <Loader2 className="w-12 h-12 animate-spin text-blue-400 mb-4" />
        <h2 className="text-xl font-semibold">Loading P&ID...</h2>
        <p className="text-slate-400 mt-2">Preparing deep-zoom viewer and detection overlays</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-900 text-white">
        <h2 className="text-xl font-semibold text-red-400 mb-2">Error</h2>
        <p className="text-slate-400 mb-6">{error}</p>
        <Link to="/" className="text-blue-400 hover:underline">Back to Home</Link>
      </div>
    )
  }

  return (
    <div className="h-screen flex flex-col bg-slate-900">
      {/* Top bar */}
      <div className="flex items-center gap-4 px-4 py-2 bg-slate-800 border-b border-slate-700">
        <Link to="/" className="text-slate-400 hover:text-white transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <span className="text-sm font-semibold text-white">PIDx</span>
        <span className="text-xs text-slate-400">P&ID Viewer</span>

        <div className="flex-1 mx-4">
          <TagSearch />
        </div>

        <ViewerToolbar />
      </div>

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left sidebar — controls */}
        <div className="w-72 bg-slate-50 border-r border-slate-200 overflow-y-auto p-3 space-y-3 flex-shrink-0">
          <AccuracySlider />
          <TypeToggles />
          <CorrectionPanel />
        </div>

        {/* Viewer */}
        <div className="flex-1 relative">
          <PidViewer tilesUrl={tilesUrl} />
        </div>

        {/* Right panel */}
        {rightPanel && (
          <div className="w-80 border-l border-slate-200 bg-white flex-shrink-0 overflow-hidden">
            {rightPanel === 'inspection' && <InspectionPanel />}
            {rightPanel === 'query' && <QueryPanel />}
            {rightPanel === 'inventory' && <InventoryTable />}
            {rightPanel === 'export' && <ListExport />}
          </div>
        )}
      </div>

      {/* Three-point comparison modal */}
      {showComparison && <ThreePointView />}
    </div>
  )
}
