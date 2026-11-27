import React, { useState, useEffect, useRef } from 'react'
import {
  Search,
  Sparkles,
  Server,
  Cpu,
  Terminal,
  FileText,
  Compass,
  X,
  Play,
  Zap,
  Trash2,
  Sliders,
  Key,
  ShieldAlert,
  ExternalLink,
  ChevronDown
} from 'lucide-react'
import AgentTimeline from './components/AgentTimeline'
import ResearchCard from './components/ResearchCard'
import BlogPostViewer from './components/BlogPostViewer'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

const SUGGESTIONS = [
  "The future of India in every sector",
  "Recent breakthroughs in Agentic AI",
  "The history of temples in India"
]

const PROVIDER_MODELS = {
  groq: [
    { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant (Ultra Fast)' },
    { id: 'openai/gpt-oss-120b', name: 'GPT OSS 120B' }
  ],
  gemini: [
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (Latest - Recommended)' },
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash (Fast)' },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite (Lightweight)' }
  ],
  ollama: [
    { id: 'gemma3:270m', name: 'Gemma 3 270M (Verified Fast Local)' }
  ]
}

const EXCLUDED_OLLAMA_MODELS = ['llama3:latest', 'mistral:latest', 'llama3']

export default function App() {
  const [topic, setTopic] = useState('')
  const [activeTab, setActiveTab] = useState('post') // 'post' | 'research' | 'logs'
  const [isProcessing, setIsProcessing] = useState(false)

  // LLM Settings State (Saved in localStorage)
  const [provider, setProvider] = useState(() => {
    const saved = localStorage.getItem('llm_provider')
    if (!saved || saved === 'openai') return 'groq'
    return saved
  })
  const [model, setModel] = useState(() => {
    const saved = localStorage.getItem('llm_model')
    if (saved === 'llama-3.3-70b-versatile' || saved === 'mixtral-8x7b-32768' || (saved && saved.startsWith('gpt-'))) {
      return 'llama-3.1-8b-instant'
    }
    if (['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-3.1-pro-preview'].includes(saved)) {
      return 'gemini-3.8-flash'
    }
    if (['llama3:latest', 'mistral:latest', 'llama3', 'llama3.2:1b', 'phi3:mini'].includes(saved)) {
      return 'gemma3:270m'
    }
    return saved || 'llama-3.1-8b-instant'
  })
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(`llm_api_key_${provider}`) || '')
  const [groqModels, setGroqModels] = useState(PROVIDER_MODELS.groq)
  const [numThreads, setNumThreads] = useState(() => parseInt(localStorage.getItem('llm_num_threads') || '2', 10))
  const [showSettings, setShowSettings] = useState(false)
  const [showKeyInput, setShowKeyInput] = useState(false)

  // Agent Pipeline States
  const [researcherStatus, setResearcherStatus] = useState('idle') // 'idle' | 'running' | 'complete' | 'error'
  const [writerStatus, setWriterStatus] = useState('idle') // 'idle' | 'running' | 'complete' | 'error'
  const [writerError, setWriterError] = useState(null)
  const [failedAgent, setFailedAgent] = useState(null) // 'Researcher' | 'Writer' | null
  const [researcherDuration, setResearcherDuration] = useState(null)
  const [writerDuration, setWriterDuration] = useState(null)

  // Results State
  const [researchData, setResearchData] = useState([])
  const [blogPost, setBlogPost] = useState('')
  const [logs, setLogs] = useState([])

  // Health Status
  const [health, setHealth] = useState({
    backend: 'checking',
    ollama_running: false,
    ollama_version: null,
    llama3_available: false,
    available_models: [],
    message: ''
  })
  const [isCheckingHealth, setIsCheckingHealth] = useState(false)

  const logEndRef = useRef(null)
  const abortControllerRef = useRef(null)
  const readerRef = useRef(null)
  const isProcessingRef = useRef(isProcessing)

  useEffect(() => {
    isProcessingRef.current = isProcessing
  }, [isProcessing])

  const handleCancelRun = (e) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    if (readerRef.current) {
      readerRef.current.cancel().catch(() => { })
      readerRef.current = null
    }
    isProcessingRef.current = false
    setIsProcessing(false)
    setResearcherStatus('idle')
    setWriterStatus('idle')
    setResearcherDuration(null)
    setWriterDuration(null)
    setResearchData([])
    setBlogPost('')
    setWriterError(null)
    setFailedAgent(null)
    addLog('System', 'warn', 'Pipeline cancelled by user.')
  }

  // Auto-save settings changes to localStorage
  useEffect(() => {
    localStorage.setItem('llm_provider', provider)
  }, [provider])

  useEffect(() => {
    localStorage.setItem('llm_model', model)
  }, [model])

  useEffect(() => {
    localStorage.setItem(`llm_api_key_${provider}`, apiKey)
  }, [apiKey, provider])

  useEffect(() => {
    localStorage.setItem('llm_num_threads', String(numThreads))
  }, [numThreads])

  // Dynamically fetch active Groq models when Groq provider and API key are set
  useEffect(() => {
    if (provider !== 'groq') return
    const trimmedKey = apiKey.trim()
    if (!trimmedKey) {
      setGroqModels(PROVIDER_MODELS.groq)
      return
    }

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/groq-models?api_key=${encodeURIComponent(trimmedKey)}`,
          { method: 'GET', signal: controller.signal }
        )
        if (!res.ok) throw new Error('Failed to fetch Groq models')
        const data = await res.json()
        const fetched = Array.isArray(data.models) && data.models.length > 0
          ? data.models
          : PROVIDER_MODELS.groq
        setGroqModels(fetched)
        setModel((prevModel) =>
          fetched.some((m) => m.id === prevModel) ? prevModel : fetched[0].id
        )
      } catch (err) {
        if (err.name === 'AbortError') return
        setGroqModels(PROVIDER_MODELS.groq)
      }
    }, 300)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [provider, apiKey])

  const filteredOllamaIds = (health.available_models || []).filter(
    (id) => !EXCLUDED_OLLAMA_MODELS.includes(String(id).toLowerCase())
  )

  const ollamaModels =
    filteredOllamaIds.length > 0
      ? filteredOllamaIds.map((id) => ({
        id,
        name: PROVIDER_MODELS.ollama.find((m) => m.id === id)?.name || id
      }))
      : PROVIDER_MODELS.ollama

  // Auto-sync Ollama model selection with lightweight local models from /api/health
  useEffect(() => {
    if (provider !== 'ollama') return
    const allowedIds = ollamaModels.map((m) => m.id)
    if (allowedIds.length === 0) return
    setModel((prevModel) =>
      allowedIds.includes(prevModel) ? prevModel : allowedIds[0]
    )
  }, [provider, health.available_models])

  // Update default model when provider changes if current model is invalid
  const handleProviderChange = (newProvider) => {
    setProvider(newProvider)
    setApiKey(localStorage.getItem(`llm_api_key_${newProvider}`) || '')
    const available =
      newProvider === 'groq'
        ? groqModels
        : newProvider === 'ollama'
          ? ollamaModels
          : PROVIDER_MODELS[newProvider]
    if (available && available.length > 0) {
      setModel(available[0].id)
    }
  }

  // Auto-scroll logs
  useEffect(() => {
    if (activeTab === 'logs' && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [logs, activeTab])

  // Helper to add timestamped logs
  const addLog = (node, status, message, rawData = null) => {
    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
    setLogs(prev => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        timestamp,
        node,
        status,
        message,
        rawData
      }
    ])
  }

  // Health check query
  const checkHealthStatus = async () => {
    if (isProcessingRef.current) return // Pause background health check while generation is running
    setIsCheckingHealth(true)
    try {
      const res = await fetch(`${API_BASE_URL}/api/health`, { method: 'GET' })
      if (!res.ok) throw new Error('Health check failed')
      const data = await res.json()
      setHealth({
        backend: 'healthy',
        ollama_running: data.ollama_running,
        ollama_version: data.ollama_version,
        llama3_available: data.llama3_available,
        available_models: data.available_models || [],
        message: data.message
      })
    } catch (err) {
      setHealth({
        backend: 'offline',
        ollama_running: false,
        ollama_version: null,
        llama3_available: false,
        available_models: [],
        message: 'Backend server is unreachable on port 8000'
      })
    } finally {
      setIsCheckingHealth(false)
    }
  }

  useEffect(() => {
    checkHealthStatus()
    const interval = setInterval(checkHealthStatus, 20000)
    return () => clearInterval(interval)
  }, [])

  // Execute Agent Pipeline via SSE
  const handleRunPipeline = async (e) => {
    if (e) e.preventDefault()
    const query = topic.trim()
    if (!query || isProcessing) return

    // Reset pipeline state
    setIsProcessing(true)
    setResearcherStatus('idle')
    setWriterStatus('idle')
    setWriterError(null)
    setFailedAgent(null)
    setResearcherDuration(null)
    setWriterDuration(null)
    setResearchData([])
    setBlogPost('')
    setLogs([])
    setActiveTab('post')

    const engineName = provider === 'groq' ? 'Groq Cloud API' : provider === 'gemini' ? 'Google Gemini API' : 'Local Ollama'
    addLog('System', 'info', `Initialized LangGraph pipeline for topic: "${query}" using ${engineName} (${model})`)

    // Abort any existing request before starting a new pipeline run
    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    const researcherStartTime = Date.now()
    let writerStartTime = null

    try {
      addLog('System', 'info', `Connecting to SSE endpoint: ${API_BASE_URL}/api/generate-stream`)
      const response = await fetch(`${API_BASE_URL}/api/generate-stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          topic: query,
          provider: provider,
          model: model,
          api_key: apiKey,
          num_threads: numThreads
        })
      })

      if (!response.ok) {
        throw new Error(`HTTP error ${response.status}: ${response.statusText}`)
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported on response body')
      }

      const reader = response.body.getReader()
      readerRef.current = reader
      const decoder = new TextDecoder('utf-8')
      let buffer = ''

      const processSseLine = (line) => {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data:')) return

        const jsonString = trimmed.replace(/^data:\s*/, '')
        try {
          const event = JSON.parse(jsonString)

          if (event.node === 'pipeline') {
            if (event.status === 'running') {
              addLog('System', 'running', 'Pipeline execution started.')
            }
          } else if (event.node === 'Researcher') {
            if (event.status === 'running') {
              setResearcherStatus('running')
              addLog('Researcher', 'running', 'Connecting to DuckDuckGo search engine (ddgs)...')
            } else if (event.status === 'complete') {
              const duration = ((Date.now() - researcherStartTime) / 1000).toFixed(1)
              setResearcherDuration(duration)
              setResearcherStatus('complete')
              setResearchData(event.data || [])
              addLog('Researcher', 'complete', `Gathered search results in ${duration}s`, event.data)
              writerStartTime = Date.now()
            } else if (event.status === 'failed') {
              const duration = ((Date.now() - researcherStartTime) / 1000).toFixed(1)
              setResearcherDuration(duration)
              setResearcherStatus('error')
              setWriterStatus('idle')
              setFailedAgent('Researcher')
              setWriterError(event.error || 'Search failed')
              setResearchData([])
              addLog('Researcher', 'error', `Researcher Agent failed: ${event.error || 'Search failed'}`)
            }
          } else if (event.node === 'Writer') {
            if (event.status === 'running') {
              setWriterStatus('running')
              setWriterError(null)
              setFailedAgent(null)
              addLog('Writer', 'running', `Synthesizing research using ${engineName} (${model})...`)
            } else if (event.status === 'complete') {
              const duration = writerStartTime ? ((Date.now() - writerStartTime) / 1000).toFixed(1) : 0
              setWriterDuration(duration)
              setWriterStatus('complete')
              setWriterError(null)
              setFailedAgent(null)
              setBlogPost(event.data || '')
              addLog('Writer', 'complete', `Blog post drafted successfully in ${duration}s`)
            } else if (event.status === 'failed') {
              const duration = writerStartTime ? ((Date.now() - writerStartTime) / 1000).toFixed(1) : 0
              setWriterDuration(duration)
              setWriterStatus('error')
              setFailedAgent('Writer')
              setWriterError(event.error || 'Writer Agent failed to generate content.')
              setBlogPost('')
              addLog('Writer', 'error', `Writer Agent generation failed: ${event.error || 'Unknown error'}`)
            }
          } else if (event.node === 'complete') {
            addLog('System', 'success', 'LangGraph workflow completed execution successfully.')
            if (event.result) {
              if (event.result.research_data) setResearchData(event.result.research_data)
              if (event.result.blog_post) setBlogPost(event.result.blog_post)
            }
          } else if (event.node === 'error' || event.status === 'failed') {
            const errText = event.error || 'Pipeline execution failed.'
            addLog('System', 'error', `Pipeline error: ${errText}`)
            setResearcherStatus(prev => prev === 'running' ? 'error' : prev)
            setWriterStatus(prev => prev === 'running' ? 'error' : prev)
            setWriterError(errText)
            setBlogPost('')
          }
        } catch (parseErr) {
          console.warn('Could not parse SSE chunk:', jsonString, parseErr)
        }
      }

      while (true) {
        if (controller.signal.aborted) break
        const { done, value } = await reader.read()
        if (done || controller.signal.aborted) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() // keep unparsed remainder

        for (const line of lines) {
          if (controller.signal.aborted) break
          processSseLine(line)
        }
      }

      if (!controller.signal.aborted) {
        buffer += decoder.decode()
        processSseLine(buffer)
      }
    } catch (err) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        return
      }
      console.error('SSE connection error:', err)
      addLog('System', 'error', `Connection error: ${err.message}`)
      setResearcherStatus(prev => prev === 'running' ? 'error' : prev)
      setWriterStatus(prev => prev === 'running' ? 'error' : prev)
      setWriterError(err.message || 'Pipeline execution interrupted.')
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
        readerRef.current = null
        setIsProcessing(false)
      }
    }
  }

  const handleSelectSuggestion = (suggestedTopic) => {
    setTopic(suggestedTopic)
  }

  const clearQuery = () => {
    setTopic('')
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Background Decorative Gradients */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl" />
        <div className="absolute top-1/3 -right-40 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl" />
        <div className="absolute bottom-10 left-1/3 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl" />
      </div>

      {/* Navigation / Header */}
      <header className="relative z-10 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md sticky top-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 p-0.5 shadow-lg shadow-indigo-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Zap className="w-5 h-5 text-indigo-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  LangGraph Multi-Agent Researcher & Writer
                </h1>
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-950 text-indigo-300 border border-indigo-800/80">
                  v1.2 High-Performance
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Autonomous StateGraph · DuckDuckGo Research · Cloud & Local LLM Support
              </p>
            </div>
          </div>

          {/* Controls & Badges */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* LLM Engine Indicator Badge */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-950/70 border border-indigo-800/80 text-indigo-300">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span className="capitalize font-semibold">{provider}:</span>
              <span className="text-slate-300 font-mono text-[11px] truncate max-w-[110px]">{model}</span>
            </div>

            {/* Backend Badge */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-900 border border-slate-800">
              <Server className="w-3.5 h-3.5 text-slate-400" />
              <span className="flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${health.backend === 'healthy'
                    ? 'bg-emerald-400'
                    : health.backend === 'checking'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-rose-400'
                    }`}
                />
                <span className={health.backend === 'healthy' ? 'text-emerald-400 font-medium' : 'text-slate-300'}>
                  {health.backend === 'healthy' ? 'Online' : 'Offline'}
                </span>
              </span>
            </div>

            {/* Settings Modal Button */}
            <button
              onClick={() => setShowSettings(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition-all cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>LLM Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Laptop Freeze Resolution Banner */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <div className="p-3.5 rounded-2xl bg-indigo-950/40 border border-indigo-800/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-cyan-400 flex-shrink-0" />
            <span className="text-slate-200">
              <strong className="text-cyan-300">Prevent Laptop Freezing:</strong> Running local 8B models (Ollama <code className="bg-slate-900 px-1 py-0.5 rounded text-indigo-300">llama3</code>) can consume 100% of CPU cores. Use <strong className="text-white">Groq / Gemini Cloud API</strong> (0% CPU, free) or switch Ollama to <strong className="text-white">Resource Saver Mode (2 CPU threads)</strong>.
            </span>
          </div>

          <button
            onClick={() => setShowSettings(true)}
            className="px-3 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white font-medium transition-colors flex-shrink-0"
          >
            Configure Engine
          </button>
        </div>
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-6 relative">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Sliders className="w-5 h-5 text-indigo-400" />
                <h3 className="text-lg font-bold text-white">Performance & LLM Settings</h3>
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Provider Tabs */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider block">
                Select LLM Provider
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: 'groq', name: '🚀 Groq (Fast)', badge: 'Cloud (0% CPU)' },
                  { id: 'gemini', name: '⚡ Gemini', badge: 'Cloud (0% CPU)' },
                  { id: 'ollama', name: '💻 Ollama', badge: 'Local (CPU)' }
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleProviderChange(p.id)}
                    className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all ${provider === p.id
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/20'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800/80'
                      }`}
                  >
                    <span className="text-xs font-bold">{p.name}</span>
                    <span className={`text-[9px] mt-1 ${provider === p.id ? 'text-indigo-200' : 'text-slate-400'}`}>
                      {p.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Model Selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider block">
                Model Choice
              </label>
              <div className="relative">
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 appearance-none pr-10"
                >
                  {(provider === 'groq' ? groqModels : provider === 'ollama' ? ollamaModels : (PROVIDER_MODELS[provider] || [])).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
              </div>
            </div>

            {/* API Key Input (for Cloud Providers) */}
            {provider !== 'ollama' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{provider.toUpperCase()} API Key</span>
                  </label>
                  {provider === 'groq' && (
                    <a
                      href="https://console.groq.com/keys"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-1"
                    >
                      Get free Groq Key <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {provider === 'gemini' && (
                    <a
                      href="https://aistudio.google.com/app/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-1"
                    >
                      Get free Gemini Key <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="relative flex items-center">
                  <input
                    type={showKeyInput ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={`Enter your ${provider.toUpperCase()} API Key (e.g. gsk_...)`}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono pr-16"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeyInput(!showKeyInput)}
                    className="absolute right-2 px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200"
                  >
                    {showKeyInput ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  API keys are stored safely in your local browser storage and never logged.
                </p>
              </div>
            )}

            {/* Ollama CPU Thread Limit (Resource Saver Mode) */}
            {provider === 'ollama' && (
              <div className="space-y-3 bg-slate-950/80 p-4 rounded-2xl border border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Cpu className="w-4 h-4 text-cyan-400" />
                      Ollama Resource Saver (CPU Thread Control)
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Limits maximum CPU cores used by Ollama to prevent laptop freezing/hanging.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-950 text-indigo-300 font-mono font-bold text-xs border border-indigo-800">
                    {numThreads} Threads
                  </span>
                </div>

                <input
                  type="range"
                  min="1"
                  max="4"
                  step="1"
                  value={numThreads}
                  onChange={(e) => setNumThreads(parseInt(e.target.value, 10))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />

                <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                  <span>1 Core (Safest / Low CPU)</span>
                  <span>2 Cores (Recommended)</span>
                  <span>4 Cores (Faster)</span>
                </div>
              </div>
            )}

            {/* Close / Save Button */}
            <div className="pt-2">
              <button
                onClick={() => setShowSettings(false)}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-sm transition-colors shadow-lg shadow-indigo-600/20"
              >
                Save Settings & Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Search & Prompt Section */}
        <section className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 md:p-8 backdrop-blur-md shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/5 rounded-full blur-2xl pointer-events-none" />

          <div className="max-w-3xl mx-auto text-center mb-6">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              What topic would you like the agents to research and write about?
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              The Researcher Node will query live DuckDuckGo facts, and the Writer Node will craft a detailed blog post using {provider === 'groq' ? 'Groq Cloud API' : provider === 'gemini' ? 'Google Gemini API' : 'Local Ollama'}.
            </p>
          </div>

          <form onSubmit={handleRunPipeline} className="max-w-3xl mx-auto">
            <div className="relative flex items-center">
              <div className="absolute left-4 text-slate-400 pointer-events-none">
                <Search className="w-5 h-5 text-indigo-400" />
              </div>

              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Enter any topic (e.g. Recent breakthroughs in Agentic AI)..."
                disabled={isProcessing}
                className="w-full pl-12 pr-28 py-4 bg-slate-950/90 border border-slate-700/80 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all text-sm sm:text-base shadow-inner disabled:opacity-60"
              />

              {topic && !isProcessing && (
                <button
                  type="button"
                  onClick={clearQuery}
                  className="absolute right-36 text-slate-400 hover:text-slate-200 p-1 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {isProcessing ? (
                <button
                  key="cancel-run-btn"
                  type="button"
                  onClick={handleCancelRun}
                  className="absolute right-2 px-4 sm:px-6 py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all duration-200 shadow-md flex items-center gap-2 cursor-pointer group"
                >
                  <X className="w-4 h-4 text-white" />
                  <span>Cancel Run</span>
                </button>
              ) : (
                <button
                  key="run-pipeline-btn"
                  type="submit"
                  disabled={!topic.trim()}
                  className="absolute right-2 px-4 sm:px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-600 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all duration-200 shadow-md flex items-center gap-2 disabled:cursor-not-allowed group"
                >
                  <Play className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" />
                  <span>Run Pipeline</span>
                </button>
              )}
            </div>

            {/* Suggestion Pills */}
            <div className="mt-4 flex items-center justify-center gap-2 flex-wrap text-xs">
              <span className="text-slate-400 font-medium">Try suggestions:</span>
              {SUGGESTIONS.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSelectSuggestion(sug)}
                  disabled={isProcessing}
                  className="px-3 py-1.5 rounded-full bg-slate-800/80 hover:bg-indigo-950/60 hover:text-indigo-300 text-slate-300 border border-slate-700/70 hover:border-indigo-800 transition-all cursor-pointer disabled:opacity-50"
                >
                  {sug}
                </button>
              ))}
            </div>
          </form>
        </section>

        {/* Execution Pipeline Stepper */}
        <AgentTimeline
          researcherStatus={researcherStatus}
          writerStatus={writerStatus}
          researcherDuration={researcherDuration}
          writerDuration={writerDuration}
          provider={provider}
          model={model}
        />

        {/* Output Container with Tabs */}
        <section className="space-y-4">
          {/* Tabs Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('post')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${activeTab === 'post'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800'
                  }`}
              >
                <FileText className="w-4 h-4" />
                <span>Blog Post Output</span>
                {blogPost && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                )}
              </button>

              <button
                onClick={() => setActiveTab('research')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${activeTab === 'research'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800'
                  }`}
              >
                <Compass className="w-4 h-4" />
                <span>Research Findings</span>
                {researchData.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-800 text-indigo-300 border border-indigo-800/80">
                    {researchData.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('logs')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${activeTab === 'logs'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800'
                  }`}
              >
                <Terminal className="w-4 h-4" />
                <span>Execution Stream Log</span>
                {logs.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-300 font-mono">
                    {logs.length}
                  </span>
                )}
              </button>
            </div>

            {activeTab === 'logs' && logs.length > 0 && (
              <button
                onClick={() => setLogs([])}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-rose-400 hover:bg-slate-900 border border-slate-800 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Logs</span>
              </button>
            )}
          </div>

          {/* Tab 1: Blog Post Viewer */}
          {activeTab === 'post' && (
            <BlogPostViewer
              blogPost={blogPost}
              topic={topic}
              writerStatus={writerStatus}
              writerError={writerError}
              failedAgent={failedAgent}
              provider={provider}
              model={model}
            />
          )}

          {/* Tab 2: Research Cards */}
          {activeTab === 'research' && (
            <ResearchCard researchData={researchData} />
          )}

          {/* Tab 3: Execution Stream Logs */}
          {activeTab === 'logs' && (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-6 font-mono text-xs shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800 text-slate-400 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  <span className="ml-2 font-semibold text-slate-300">langgraph-stream.log</span>
                </div>
                <span>Server-Sent Events (SSE)</span>
              </div>

              {logs.length === 0 ? (
                <div className="py-12 text-center text-slate-600">
                  <Terminal className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  No events logged yet. Execute a pipeline run to observe live streaming events.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-2">
                  {logs.map((log) => {
                    const nodeColor =
                      log.node === 'Researcher'
                        ? 'text-indigo-400 border-indigo-800 bg-indigo-950/40'
                        : log.node === 'Writer'
                          ? 'text-cyan-400 border-cyan-800 bg-cyan-950/40'
                          : log.node === 'System'
                            ? 'text-amber-400 border-amber-800 bg-amber-950/40'
                            : 'text-slate-400 border-slate-800 bg-slate-900';

                    return (
                      <div
                        key={log.id}
                        className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/80 leading-relaxed hover:border-slate-700 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 mb-1 flex-wrap">
                          <span className="text-slate-500 text-[11px] font-mono">[{log.timestamp}]</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${nodeColor}`}>
                            {log.node}
                          </span>
                          <span className="text-[11px] text-slate-400 uppercase tracking-wide">
                            {log.status}
                          </span>
                        </div>

                        <p className="text-slate-200 mt-1 pl-1">
                          {log.message}
                        </p>

                        {log.rawData && (
                          <div className="mt-2 p-2 rounded bg-slate-950 border border-slate-800/80 text-[11px] text-slate-400 overflow-x-auto">
                            <pre className="whitespace-pre-wrap">
                              {typeof log.rawData === 'object' ? JSON.stringify(log.rawData, null, 2) : String(log.rawData)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )
                  })}
                  <div ref={logEndRef} />
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-slate-800/80 bg-slate-950/90 py-6 mt-12 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-300">LangGraph Multi-Agent Researcher & Writer</span>
            <span>·</span>
            <span>FastAPI + Vite + React + Tailwind</span>
          </div>

          <div className="text-slate-400">
            Powered by LangChain, LangGraph, DuckDuckGo & Multi-LLM Support
          </div>
        </div>
      </footer>
    </div>
  )
}
