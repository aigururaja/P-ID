import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Play, Star } from 'lucide-react'
import { getDemos } from '../../api/client'

const COMPLEXITY_COLORS = {
  Low: 'bg-emerald-100 text-emerald-700',
  Medium: 'bg-amber-100 text-amber-700',
  High: 'bg-red-100 text-red-700',
}

export default function DemoGallery() {
  const navigate = useNavigate()
  const [demos, setDemos] = useState([])

  useEffect(() => {
    getDemos()
      .then((data) => {
        if (data.demos && data.demos.length > 0) {
          setDemos(data.demos)
        }
      })
      .catch(() => {})
  }, [])

  const handleClick = (demo) => {
    navigate(`/viewer/${demo.id}?demo=true`)
  }

  if (demos.length === 0) return null

  return (
    <section className="max-w-5xl mx-auto px-6 py-16">
      <div className="text-center mb-10">
        <h2 className="text-3xl font-bold text-slate-800 mb-3">Explore Demo P&IDs</h2>
        <p className="text-slate-500">
          Click a sample drawing to see AI detection in action — instant results, no upload needed
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {demos.map((demo) => (
          <button
            key={demo.id}
            onClick={() => handleClick(demo)}
            className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white
              text-left transition-all duration-200
              hover:shadow-lg hover:border-blue-300 hover:-translate-y-0.5 cursor-pointer"
          >
            {/* Thumbnail */}
            <div className="aspect-[4/3] bg-gradient-to-br from-slate-100 to-slate-200 overflow-hidden">
              {demo.thumbnail_url ? (
                <img
                  src={demo.thumbnail_url}
                  alt={demo.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <div className="text-center">
                    <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center mx-auto mb-2 group-hover:bg-blue-200 transition-colors">
                      <Play className="w-5 h-5 text-blue-600 ml-0.5" />
                    </div>
                    <span className="text-xs text-slate-400">Click to explore</span>
                  </div>
                </div>
              )}
            </div>

            <div className="p-3">
              <h4 className="font-semibold text-sm text-slate-800 truncate">{demo.name}</h4>
              <p className="text-xs text-slate-500 mt-0.5 truncate">{demo.description}</p>
              <div className="mt-2">
                <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${COMPLEXITY_COLORS[demo.complexity] || COMPLEXITY_COLORS.Medium}`}>
                  {demo.complexity}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}
