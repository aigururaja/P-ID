import HeroSection from '../components/landing/HeroSection'
import UploadZone from '../components/landing/UploadZone'
import HowItWorks from '../components/landing/HowItWorks'
import DemoGallery from '../components/landing/DemoGallery'

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <HeroSection />
      <UploadZone />
      <HowItWorks />
      <DemoGallery />

      {/* Footer */}
      <footer className="border-t border-slate-200 py-8 text-center">
        <p className="text-sm text-slate-400">
          <span className="font-semibold text-slate-600">PIDx</span> — AI-Powered P&ID Digitization
        </p>
        <p className="text-xs text-slate-400 mt-1">Built for process engineers, by process engineers</p>
      </footer>
    </div>
  )
}
