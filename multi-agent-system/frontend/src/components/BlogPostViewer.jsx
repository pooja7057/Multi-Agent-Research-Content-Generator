import React, { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Copy, Check, Download, FileText, Sparkles, BookOpen, Clock, AlertCircle } from 'lucide-react'

export default function BlogPostViewer({ blogPost, topic, writerStatus, writerError, failedAgent = null, provider = 'ollama', model = 'llama3' }) {
  const [copied, setCopied] = useState(false)
  const safeBlogPost = typeof blogPost === 'string' ? blogPost : ''
  const providerLabel = (provider || 'ollama').toUpperCase()
  const modelLabel = model || 'llama3'
  const isResearcherFailure = failedAgent === 'Researcher'

  const handleCopy = () => {
    if (!safeBlogPost) return
    navigator.clipboard?.writeText(safeBlogPost)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    if (!safeBlogPost) return
    const element = document.createElement('a')
    const file = new Blob([safeBlogPost], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(file)
    element.href = url
    const sanitizedTopic = (topic || 'blog-post').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    element.download = `${sanitizedTopic}.md`
    document.body.appendChild(element)
    element.click()
    document.body.removeChild(element)
    URL.revokeObjectURL(url)
  }

  // Handle Agent Error State
  if (writerStatus === 'error' || writerError || isResearcherFailure) {
    return (
      <div className="bg-rose-950/20 border border-rose-500/40 rounded-2xl p-6 md:p-8 backdrop-blur-md shadow-2xl space-y-4">
        <div className="flex items-center gap-3 pb-4 border-b border-rose-900/50">
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-rose-300">
              {isResearcherFailure ? 'Researcher Agent Search Failed' : 'Writer Agent Generation Failed'}
            </h3>
            <p className="text-xs text-rose-400/80">
              {isResearcherFailure
                ? 'The Researcher Agent could not retrieve web search findings from DuckDuckGo.'
                : `The Writer Agent encountered an error while invoking ${providerLabel} (${modelLabel}).`}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-rose-900/60 font-mono text-xs text-rose-300 overflow-x-auto">
          <p className="font-semibold text-rose-400 mb-1">Error Trace Details:</p>
          <pre className="whitespace-pre-wrap">
            {writerError || (isResearcherFailure ? 'No search results were retrieved for this topic.' : 'LLM generation failed or returned an empty completion.')}
          </pre>
        </div>

        <div className="space-y-2 pt-2 text-xs text-slate-300">
          <h4 className="font-semibold text-slate-200">💡 Troubleshooting Suggestions:</h4>
          {isResearcherFailure ? (
            <ul className="list-disc list-inside space-y-1 text-slate-400 pl-1">
              <li>Try simplifying or shortening the <strong>topic keyword</strong> so DuckDuckGo can find broader matches.</li>
              <li>Check your <strong>internet connection</strong> or firewall/proxy settings blocking search requests.</li>
              <li>Wait a few seconds and <strong>retry</strong>, as DuckDuckGo may temporarily rate-limit rapid queries.</li>
            </ul>
          ) : (
            <ul className="list-disc list-inside space-y-1 text-slate-400 pl-1">
              <li>Check that your <strong>API Key</strong> in LLM Settings is valid and active.</li>
              <li>Verify that your account has remaining <strong>quota or free tier credits</strong>.</li>
              <li>If using local Ollama, ensure <code>ollama serve</code> is running and the model is pulled.</li>
            </ul>
          )}
        </div>
      </div>
    )
  }

  // Calculate statistics
  const wordCount = safeBlogPost ? safeBlogPost.trim().split(/\s+/).filter(Boolean).length : 0
  const readingTime = Math.max(1, Math.ceil(wordCount / 200))

  if (!safeBlogPost.trim()) {
    return (
      <div className="flex flex-col items-center justify-center p-16 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl">
        <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/50 mb-4 text-slate-500">
          <FileText className="w-10 h-10 animate-pulse" />
        </div>
        <h4 className="text-base font-semibold text-slate-300">No Blog Post Generated Yet</h4>
        <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
          Submit a query above to start the LangGraph workflow. The DuckDuckGo researcher will gather facts and the Writer agent will craft a comprehensive markdown article.
        </p>
      </div>
    )
  }

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl backdrop-blur-md">
      {/* Post Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-800 bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            AI Drafted ({modelLabel})
          </span>

          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <BookOpen className="w-3.5 h-3.5 text-slate-400" />
            {wordCount} words
          </span>

          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            ~{readingTime} min read
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 transition-all shadow-sm"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Copy Markdown</span>
              </>
            )}
          </button>

          <button
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-all shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .MD</span>
          </button>
        </div>
      </div>

      {/* Markdown Content Area with Custom Dark Styling */}
      <div className="p-6 md:p-8 max-w-none text-slate-200">
        <div className="markdown-prose">
          <ReactMarkdown
            components={{
              h1: ({ node, ...props }) => (
                <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight mt-2 mb-6 pb-3 border-b border-slate-800" {...props} />
              ),
              h2: ({ node, ...props }) => (
                <h2 className="text-xl md:text-2xl font-bold text-slate-100 tracking-tight mt-8 mb-4 flex items-center gap-2" {...props} />
              ),
              h3: ({ node, ...props }) => (
                <h3 className="text-lg md:text-xl font-semibold text-indigo-300 mt-6 mb-3" {...props} />
              ),
              p: ({ node, ...props }) => (
                <p className="text-sm md:text-base leading-relaxed text-slate-300 mb-4 font-normal" {...props} />
              ),
              ul: ({ node, ...props }) => (
                <ul className="list-disc list-inside space-y-2 mb-4 text-sm md:text-base text-slate-300 pl-2" {...props} />
              ),
              ol: ({ node, ...props }) => (
                <ol className="list-decimal list-inside space-y-2 mb-4 text-sm md:text-base text-slate-300 pl-2" {...props} />
              ),
              li: ({ node, ...props }) => (
                <li className="leading-relaxed text-slate-300" {...props} />
              ),
              blockquote: ({ node, ...props }) => (
                <blockquote className="border-l-4 border-indigo-500 pl-4 py-2 my-4 bg-indigo-950/20 rounded-r-lg text-sm md:text-base text-slate-300 italic" {...props} />
              ),
              code: ({ node, inline, ...props }) => (
                inline ? (
                  <code className="px-1.5 py-0.5 rounded bg-slate-800 text-indigo-300 font-mono text-xs border border-slate-700/60" {...props} />
                ) : (
                  <div className="my-4 rounded-xl overflow-hidden border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-indigo-200 overflow-x-auto">
                    <code {...props} />
                  </div>
                )
              ),
              a: ({ node, ...props }) => (
                <a className="text-indigo-400 hover:text-indigo-300 underline underline-offset-4 font-medium transition-colors" target="_blank" rel="noopener noreferrer" {...props} />
              ),
              hr: () => (
                <hr className="my-8 border-slate-800" />
              )
            }}
          >
            {safeBlogPost}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  )
}
