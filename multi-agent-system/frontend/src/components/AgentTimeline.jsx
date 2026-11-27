import React from 'react'
import { Search, PenTool, CheckCircle2, Loader2, Clock, Bot, Sparkles, AlertCircle } from 'lucide-react'

/**
 * AgentTimeline Component
 * Displays the real-time execution stepper for the LangGraph multi-agent pipeline.
 *
 * @param {Object} props
 * @param {string} props.researcherStatus - 'idle' | 'running' | 'complete' | 'error'
 * @param {string} props.writerStatus - 'idle' | 'running' | 'complete' | 'error'
 * @param {number|null} props.researcherDuration - seconds taken
 * @param {number|null} props.writerDuration - seconds taken
 */
export default function AgentTimeline({
  researcherStatus = 'idle',
  writerStatus = 'idle',
  researcherDuration = null,
  writerDuration = null,
  provider = 'ollama',
  model = 'llama3'
}) {
  const getWriterEngineLabel = () => {
    const normalizedProvider = (provider || 'ollama').toLowerCase()
    if (normalizedProvider === 'groq') return `Groq Cloud API (${model || 'llama-3.1-8b-instant'})`
    if (normalizedProvider === 'gemini') return `Google Gemini API (${model || 'gemini-2.5-flash'})`
    return `Local Ollama (${model || 'llama3'} - Resource Saver)`
  }

  const steps = [
    {
      id: 'researcher',
      name: 'Researcher Agent',
      engine: 'DuckDuckGo Engine (ddgs)',
      description: 'Crawls live web data, extracting key facts, news snippets, and authoritative source URLs.',
      status: researcherStatus,
      duration: researcherDuration,
      icon: Search,
      color: 'indigo'
    },
    {
      id: 'writer',
      name: 'Writer Agent',
      engine: getWriterEngineLabel(),
      description: 'Synthesizes gathered research into a structured, engaging, citation-backed tech blog post.',
      status: writerStatus,
      duration: writerDuration,
      icon: PenTool,
      color: 'cyan'
    }
  ]

  const getStatusBadge = (status, id) => {
    switch (status) {
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30 animate-pulse">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {id === 'researcher' ? 'Searching Web...' : 'Drafting Post...'}
          </span>
        )
      case 'complete':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Completed
          </span>
        )
      case 'error':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
            Failed
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-400 border border-slate-700/50">
            <Clock className="w-3.5 h-3.5" />
            {id === 'researcher' ? 'Idle' : 'Waiting in Queue'}
          </span>
        )
    }
  }

  return (
    <div className="w-full bg-slate-900/60 border border-slate-800 rounded-2xl p-5 md:p-6 backdrop-blur-md shadow-xl">
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              LangGraph Multi-Agent Pipeline
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800">
                START → Researcher → Writer → END
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Autonomous sequential execution graph with shared memory state
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 font-mono">
          <Sparkles className="w-4 h-4 text-indigo-400" />
          <span>LangGraph v0.2</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative">
        {steps.map((step, idx) => {
          const Icon = step.icon
          const isRunning = step.status === 'running'
          const isComplete = step.status === 'complete'
          const isError = step.status === 'error'

          return (
            <div
              key={step.id}
              className={`relative rounded-xl p-4 transition-all duration-300 border ${
                isRunning
                  ? 'bg-slate-800/80 border-indigo-500 shadow-lg shadow-indigo-500/10 ring-1 ring-indigo-500/50'
                  : isComplete
                  ? 'bg-slate-900/90 border-emerald-500/40'
                  : isError
                  ? 'bg-rose-950/20 border-rose-500/50'
                  : 'bg-slate-900/40 border-slate-800/80 opacity-80'
              }`}
            >
              {/* Connector line for large screens */}
              {idx === 0 && (
                <div className="hidden md:block absolute -right-3 top-1/2 -translate-y-1/2 z-10 text-slate-600">
                  <div className="w-2 h-2 rounded-full bg-indigo-500 ring-4 ring-slate-950" />
                </div>
              )}

              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                      isRunning
                        ? 'bg-indigo-600 text-white animate-bounce'
                        : isComplete
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : isError
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        : 'bg-slate-800 text-slate-400 border border-slate-700/60'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-400">0{idx + 1}.</span>
                      <h4 className="text-sm font-semibold text-slate-100">{step.name}</h4>
                    </div>
                    <span className="text-xs text-indigo-400/90 font-mono font-medium block">
                      {step.engine}
                    </span>
                  </div>
                </div>

                <div>
                  {getStatusBadge(step.status, step.id)}
                </div>
              </div>

              <p className="text-xs text-slate-300/80 leading-relaxed mb-3">
                {step.description}
              </p>

              <div className="flex items-center justify-between text-xs pt-2.5 border-t border-slate-800/60 font-mono text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isRunning
                        ? 'bg-amber-400 animate-ping'
                        : isComplete
                        ? 'bg-emerald-400'
                        : 'bg-slate-600'
                    }`}
                  />
                  Node: <span className="text-slate-300 font-semibold">{idx === 0 ? 'Researcher' : 'Writer'}</span>
                </span>
                {step.duration != null && (
                  <span className="text-slate-400">
                    Duration: <span className="text-slate-200 font-semibold">{step.duration}s</span>
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
