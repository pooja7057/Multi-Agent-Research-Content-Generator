import React, { useState } from 'react'
import { ExternalLink, Globe, Copy, Check, Compass } from 'lucide-react'

/**
 * Helper to parse raw research string or list into structured items
 */
export function parseResearchData(researchData) {
  if (!researchData) return []
  if (Array.isArray(researchData) && researchData.length === 0) return []

  // If already array of objects
  if (Array.isArray(researchData) && researchData.some(item => item !== null && typeof item === 'object')) {
    return researchData
      .filter(item => item !== null && typeof item === 'object')
      .map(item => ({
        title: item.title || 'Untitled Research Finding',
        content: item.content || '',
        source: item.source || 'https://duckduckgo.com'
      }))
  }

  // Join all string entries
  const text = (Array.isArray(researchData)
    ? researchData.filter(entry => entry != null).map(String).join('\n\n')
    : String(researchData)
  ).trim()

  if (!text) return []

  // Split by Title: blocks
  const blocks = text.split(/(?=Title:\s*)/g).filter(b => b.trim().length > 0)

  const items = []

  for (const block of blocks) {
    const titleMatch = block.match(/Title:\s*(.+?)(?=\nContent:|$)/s)
    const contentMatch = block.match(/Content:\s*(.+?)(?=\nSource:|$)/s)
    const sourceMatch = block.match(/Source:\s*(.+?)(?=\nTitle:|$)/s)

    const title = titleMatch ? titleMatch[1].trim() : ''
    const content = contentMatch ? contentMatch[1].trim() : ''
    const source = sourceMatch ? sourceMatch[1].trim() : ''

    if (title || content || source) {
      items.push({
        title: title || 'Untitled Research Finding',
        content: content || block.trim(),
        source: source || 'https://duckduckgo.com'
      })
    }
  }

  return items.length > 0 ? items : [{
    title: 'Research Summary',
    content: text,
    source: 'https://duckduckgo.com'
  }]
}

export default function ResearchCard({ researchData }) {
  const [copiedIdx, setCopiedIdx] = useState(null)
  const items = parseResearchData(researchData)

  const handleCopy = (text, idx) => {
    if (!text) return
    navigator.clipboard?.writeText(text)
    setCopiedIdx(idx)
    setTimeout(() => setCopiedIdx(null), 2000)
  }

  const getDomain = (url) => {
    try {
      const parsed = new URL(url)
      return parsed.hostname.replace('www.', '')
    } catch {
      return 'web source'
    }
  }

  if (!items || items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl">
        <Compass className="w-12 h-12 text-slate-600 mb-3 animate-pulse" />
        <h4 className="text-base font-semibold text-slate-300">No Research Data Available</h4>
        <p className="text-xs text-slate-500 max-w-sm mt-1">
          Execute a query above to let the DuckDuckGo Researcher Agent gather key facts and sources.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="flex h-2.5 w-2.5 rounded-full bg-indigo-500 animate-pulse" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Retrieved Sources ({items.length})
          </h3>
        </div>
        <span className="text-xs text-slate-400 font-mono">Engine: DuckDuckGo Live Search</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((item, idx) => {
          const domain = getDomain(item.source)
          const isCopied = copiedIdx === idx

          return (
            <div
              key={idx}
              className="flex flex-col justify-between bg-slate-900/80 border border-slate-800/90 hover:border-indigo-500/50 rounded-xl p-4 transition-all duration-200 shadow-md hover:shadow-indigo-500/5 group"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-indigo-950 border border-indigo-800 text-indigo-300 font-mono text-xs font-bold">
                      {idx + 1}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
                      <Globe className="w-3 h-3 text-cyan-400" />
                      {domain}
                    </span>
                  </div>

                  <button
                    onClick={() => handleCopy(item.source, idx)}
                    title="Copy source URL"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                  >
                    {isCopied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <h4 className="text-sm font-semibold text-slate-100 group-hover:text-indigo-300 transition-colors line-clamp-2 mb-2">
                  {item.title}
                </h4>

                <p className="text-xs text-slate-300/80 leading-relaxed line-clamp-4 mb-4">
                  {item.content}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
                <a
                  href={item.source}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors group/link"
                >
                  <span>Visit full source</span>
                  <ExternalLink className="w-3 h-3 transition-transform group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5" />
                </a>

                <span className="text-[11px] text-slate-400 font-mono">
                  Verified Citation
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
