import { Upload, Cpu, MousePointerClick } from 'lucide-react'

const steps = [
  {
    icon: <Upload className="w-8 h-8" />,
    title: 'Upload Your P&ID',
    description: 'Drop your P&ID PDF — any size, any standard. We handle A0 sheets with ease.',
  },
  {
    icon: <Cpu className="w-8 h-8" />,
    title: 'AI Detects Everything',
    description: 'Our AI identifies every valve, instrument, equipment, and pipeline in seconds.',
  },
  {
    icon: <MousePointerClick className="w-8 h-8" />,
    title: 'Explore & Correct',
    description: 'Search tags, adjust accuracy, correct mistakes, and export structured data.',
  },
]

export default function HowItWorks() {
  return (
    <section className="max-w-5xl mx-auto px-6 py-20">
      <h2 className="text-3xl font-bold text-center text-slate-800 mb-4">How It Works</h2>
      <p className="text-center text-slate-500 mb-12">Three steps from scanned PDF to intelligent, searchable data</p>

      <div className="grid md:grid-cols-3 gap-8">
        {steps.map((step, i) => (
          <div key={i} className="relative text-center">
            {/* Connector line */}
            {i < steps.length - 1 && (
              <div className="hidden md:block absolute top-8 left-[60%] w-[80%] h-px bg-gradient-to-r from-blue-300 to-transparent" />
            )}

            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-100 text-blue-600 mb-5">
              {step.icon}
            </div>
            <div className="absolute -top-2 -right-2 md:static md:mb-0">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold">
                {i + 1}
              </span>
            </div>
            <h3 className="text-lg font-semibold text-slate-800 mb-2">{step.title}</h3>
            <p className="text-slate-500 text-sm leading-relaxed">{step.description}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
