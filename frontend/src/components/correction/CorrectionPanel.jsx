import CorrectionSummary from './CorrectionSummary'
import AddElementMode from './AddElementMode'

export default function CorrectionPanel() {
  return (
    <div className="space-y-3">
      <CorrectionSummary />
      <AddElementMode />
    </div>
  )
}
