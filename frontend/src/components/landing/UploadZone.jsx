import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload, FileUp, Loader2, CheckCircle, AlertCircle } from 'lucide-react'
import { uploadPdf, getStatus } from '../../api/client'

export default function UploadZone() {
  const navigate = useNavigate()
  const [isDragging, setIsDragging] = useState(false)
  const [status, setStatus] = useState('idle') // idle | uploading | processing | detecting | complete | error
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const handleFile = useCallback(async (file) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please upload a PDF file')
      return
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('File too large. Maximum 50MB.')
      return
    }

    setError('')
    setStatus('uploading')
    setMessage('Uploading your P&ID...')

    try {
      const result = await uploadPdf(file, (e) => {
        if (e.total) setProgress(Math.round((e.loaded / e.total) * 100))
      })

      const pidId = result.pid_id
      setStatus('processing')
      setMessage('Processing your P&ID...')

      // Poll for status
      const poll = setInterval(async () => {
        try {
          const st = await getStatus(pidId)
          setStatus(st.status)

          if (st.status === 'processing') {
            setMessage('Converting PDF to image...')
          } else if (st.status === 'detecting') {
            setMessage('AI is detecting elements...')
          } else if (st.status === 'complete') {
            setMessage(`Detection complete! Found ${st.detection_count} elements.`)
            clearInterval(poll)
            setTimeout(() => navigate(`/viewer/${pidId}`), 1000)
          } else if (st.status === 'error') {
            setError(st.message)
            setStatus('error')
            clearInterval(poll)
          }
        } catch {
          // Keep polling
        }
      }, 2000)
    } catch (err) {
      setError(err.response?.data?.detail || 'Upload failed')
      setStatus('error')
    }
  }, [navigate])

  const onDrop = useCallback((e) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }, [handleFile])

  const onDragOver = useCallback((e) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const onDragLeave = useCallback(() => setIsDragging(false), [])

  const onFileSelect = useCallback((e) => {
    const file = e.target.files[0]
    if (file) handleFile(file)
  }, [handleFile])

  const isProcessing = ['uploading', 'processing', 'detecting'].includes(status)

  return (
    <section className="max-w-3xl mx-auto px-6 -mt-12 relative z-10">
      <div
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        className={`
          relative rounded-2xl border-2 border-dashed p-12 text-center
          transition-all duration-300 cursor-pointer
          ${isDragging
            ? 'border-blue-500 bg-blue-50 scale-[1.02] shadow-xl shadow-blue-500/20'
            : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/50 shadow-lg'
          }
          ${isProcessing ? 'pointer-events-none' : ''}
        `}
      >
        {status === 'idle' && (
          <>
            <Upload className="w-12 h-12 text-blue-500 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-slate-800 mb-2">
              Drop your P&ID here
            </h3>
            <p className="text-slate-500 mb-6">PDF format, up to 50MB — any size, any standard</p>
            <label className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-colors cursor-pointer shadow-md shadow-blue-600/30">
              <FileUp className="w-5 h-5" />
              Choose PDF File
              <input type="file" accept=".pdf" onChange={onFileSelect} className="hidden" />
            </label>
          </>
        )}

        {isProcessing && (
          <div className="space-y-4">
            <Loader2 className="w-12 h-12 text-blue-500 mx-auto animate-spin" />
            <h3 className="text-xl font-semibold text-slate-800">{message}</h3>
            {status === 'uploading' && (
              <div className="w-full max-w-xs mx-auto bg-slate-200 rounded-full h-2">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
            {status === 'detecting' && (
              <p className="text-sm text-slate-500">Analyzing P&ID elements...</p>
            )}
          </div>
        )}

        {status === 'complete' && (
          <div className="space-y-3">
            <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto" />
            <h3 className="text-xl font-semibold text-emerald-700">{message}</h3>
            <p className="text-sm text-slate-500">Redirecting to viewer...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-3">
            <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
            <h3 className="text-lg font-semibold text-red-700">{error}</h3>
            <button
              onClick={() => { setStatus('idle'); setError('') }}
              className="text-sm text-blue-600 hover:underline"
            >
              Try again
            </button>
          </div>
        )}
      </div>

      {error && status === 'idle' && (
        <p className="text-center text-red-500 text-sm mt-3">{error}</p>
      )}
    </section>
  )
}
