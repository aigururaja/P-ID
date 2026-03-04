import { Cpu, Scan, FileSearch } from 'lucide-react'

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white">
      {/* Background pattern */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute inset-0" style={{
          backgroundImage: `radial-gradient(circle at 1px 1px, rgba(255,255,255,0.15) 1px, transparent 0)`,
          backgroundSize: '40px 40px',
        }} />
      </div>

      <div className="relative max-w-6xl mx-auto px-6 py-24 text-center">
        {/* Logo / Brand */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 mb-8">
          <Cpu className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-medium text-blue-200">AI-Powered Engineering</span>
        </div>

        <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight mb-6">
          <span className="text-white">See Every Element on</span>
          <br />
          <span className="bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
            Your P&ID. Instantly.
          </span>
        </h1>

        <p className="text-xl md:text-2xl text-slate-300 max-w-3xl mx-auto mb-12 leading-relaxed">
          AI-powered detection of valves, instruments, equipment, and control loops.
          Upload your P&ID and watch the magic happen.
        </p>

        {/* Stats */}
        <div className="flex justify-center gap-12 mb-12">
          <Stat icon={<Scan className="w-5 h-5" />} value="Real AI" label="Detection" />
          <Stat icon={<FileSearch className="w-5 h-5" />} value="<60s" label="Processing" />
          <Stat icon={<Cpu className="w-5 h-5" />} value="7 Types" label="Element Classes" />
        </div>
      </div>

      {/* Bottom gradient fade */}
      <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-white to-transparent" />
    </section>
  )
}

function Stat({ icon, value, label }) {
  return (
    <div className="text-center">
      <div className="flex items-center justify-center gap-1.5 text-blue-400 mb-1">
        {icon}
        <span className="text-2xl font-bold text-white">{value}</span>
      </div>
      <span className="text-sm text-slate-400">{label}</span>
    </div>
  )
}
