import {
  ZoomIn, ZoomOut, Maximize2, Home,
  MessageSquare, Table, FileDown, Map, GitCompare, ClipboardList, MousePointerClick
} from 'lucide-react'
import useViewerStore from '../../stores/viewerStore'

export default function ViewerToolbar() {
  const viewer = useViewerStore((s) => s.viewer)
  const toggleQuery = useViewerStore((s) => s.toggleQuery)
  const toggleInventory = useViewerStore((s) => s.toggleInventory)
  const toggleExport = useViewerStore((s) => s.toggleExport)
  const toggleHeatmap = useViewerStore((s) => s.toggleHeatmap)
  const toggleComparison = useViewerStore((s) => s.toggleComparison)
  const toggleLists = useViewerStore((s) => s.toggleLists)
  const showHeatmap = useViewerStore((s) => s.showHeatmap)
  const templateSelectMode = useViewerStore((s) => s.templateSelectMode)
  const setTemplateSelectMode = useViewerStore((s) => s.setTemplateSelectMode)

  return (
    <div className="flex items-center gap-1 bg-white rounded-xl shadow-lg border border-slate-200 p-1.5">
      {/* Zoom controls */}
      <ToolButton icon={<ZoomIn />} title="Zoom In" onClick={() => viewer?.viewport.zoomBy(1.5)} />
      <ToolButton icon={<ZoomOut />} title="Zoom Out" onClick={() => viewer?.viewport.zoomBy(0.67)} />
      <ToolButton icon={<Home />} title="Fit to Page" onClick={() => viewer?.viewport.goHome()} />
      <ToolButton icon={<Maximize2 />} title="Fullscreen" onClick={() => viewer?.setFullScreen(!viewer.isFullPage())} />

      <div className="w-px h-6 bg-slate-200 mx-1" />

      {/* Add Element */}
      <button
        onClick={() => setTemplateSelectMode(!templateSelectMode)}
        title="Add Element — Draw rectangle to detect"
        style={{
          padding: '6px 10px',
          borderRadius: 8,
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 12,
          fontWeight: 600,
          transition: 'all 0.2s',
          background: templateSelectMode ? '#ef4444' : '#f1f5f9',
          color: templateSelectMode ? 'white' : '#64748b',
          boxShadow: templateSelectMode ? '0 0 0 2px rgba(239,68,68,0.4)' : 'none',
        }}
      >
        <MousePointerClick style={{ width: 16, height: 16 }} />
        {templateSelectMode ? 'Drawing Mode ON' : 'Add'}
      </button>

      <div className="w-px h-6 bg-slate-200 mx-1" />

      {/* Feature buttons */}
      <ToolButton icon={<MessageSquare />} title="Ask the P&ID" onClick={toggleQuery} />
      <ToolButton icon={<Table />} title="Element Inventory" onClick={toggleInventory} />
      <ToolButton icon={<ClipboardList />} title="Engineering Lists" onClick={toggleLists} />
      <ToolButton icon={<FileDown />} title="Export Lists" onClick={toggleExport} />
      <ToolButton icon={<Map />} title="Confidence Heatmap" onClick={toggleHeatmap} active={showHeatmap} />
      <ToolButton icon={<GitCompare />} title="Compare Accuracy" onClick={toggleComparison} />
    </div>
  )
}

function ToolButton({ icon, title, onClick, active }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`p-2 rounded-lg transition-colors ${
        active
          ? 'bg-blue-100 text-blue-600'
          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
      }`}
    >
      <span className="w-4.5 h-4.5 block [&>svg]:w-4.5 [&>svg]:h-4.5">{icon}</span>
    </button>
  )
}
