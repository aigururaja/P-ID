import { useState } from 'react'
import { Send, X, Loader2, Sparkles } from 'lucide-react'
import { queryPid } from '../../api/client'
import useDetectionStore from '../../stores/detectionStore'
import useViewerStore from '../../stores/viewerStore'

export default function QueryPanel() {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const pidId = useDetectionStore((s) => s.pidId)
  const setHighlightedElements = useDetectionStore((s) => s.setHighlightedElements)
  const toggleQuery = useViewerStore((s) => s.toggleQuery)

  const SUGGESTIONS = [
    'Show me all safety valves',
    'What instruments are in the cooling loop?',
    'List all pressure transmitters',
    'Describe the main process flow',
  ]

  const handleSubmit = async (q) => {
    const query = q || question
    if (!query.trim() || !pidId) return

    setMessages((prev) => [...prev, { role: 'user', text: query }])
    setQuestion('')
    setLoading(true)

    try {
      const result = await queryPid(pidId, query)
      setMessages((prev) => [...prev, {
        role: 'assistant',
        text: result.answer,
        highlights: result.highlighted_elements,
      }])
      if (result.highlighted_elements?.length) {
        setHighlightedElements(result.highlighted_elements)
      }
    } catch (err) {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        text: 'Sorry, I couldn\'t process that question. Please try again.',
      }])
    }
    setLoading(false)
  }

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-purple-500" />
          <h3 className="font-semibold text-slate-800 text-sm">Ask the P&ID</h3>
        </div>
        <button onClick={toggleQuery} className="text-slate-400 hover:text-slate-600">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Ask questions about your P&ID in plain English:</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => handleSubmit(s)}
                className="block w-full text-left text-sm px-3 py-2 rounded-lg bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-700 transition-colors"
              >
                "{s}"
              </button>
            ))}
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`text-sm ${msg.role === 'user'
              ? 'ml-8 bg-blue-600 text-white rounded-2xl rounded-br-sm px-4 py-2'
              : 'mr-4 bg-slate-100 text-slate-700 rounded-2xl rounded-bl-sm px-4 py-3'
            }`}
          >
            {msg.text}
            {msg.highlights?.length > 0 && (
              <p className="text-xs mt-2 opacity-70">
                Highlighted {msg.highlights.length} element{msg.highlights.length > 1 ? 's' : ''} on the drawing
              </p>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Analyzing P&ID...
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-4 border-t border-slate-200">
        <form
          onSubmit={(e) => { e.preventDefault(); handleSubmit() }}
          className="flex items-center gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about this P&ID..."
            disabled={loading}
            className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  )
}
