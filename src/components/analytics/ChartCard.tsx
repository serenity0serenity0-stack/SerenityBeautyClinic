import React, { useEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { GlassCard } from '../ui/GlassCard'

interface ChartCardProps {
  title: string
  /** One or two plain-language sentences: what this shows and what to do with it. */
  info: string
  /** Reads the current data, so it changes when the numbers change. */
  caption: React.ReactNode
  isEmpty?: boolean
  emptyLabel: string
  children: React.ReactNode
  className?: string
}

/**
 * Chart frame: title, an unobtrusive info toggle, the chart, and the line of
 * text under it that describes what the chart is currently showing.
 */
export const ChartCard: React.FC<ChartCardProps> = ({
  title,
  info,
  caption,
  isEmpty = false,
  emptyLabel,
  children,
  className = '',
}) => {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('touchstart', close)
    }
  }, [open])

  return (
    <GlassCard animated={false} className={`!p-4 sm:!p-5 ${className}`}>
      <div className="flex items-start justify-between gap-2 mb-3">
        <h3 className="text-sm sm:text-base font-semibold text-white leading-snug">{title}</h3>
        <div ref={wrapRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={info}
            aria-expanded={open}
            className="mt-0.5 text-gray-500 hover:text-gold-400 transition-colors"
          >
            <Info size={14} aria-hidden="true" />
          </button>
          {open && (
            <div
              role="tooltip"
              className="glass absolute end-0 top-6 z-30 w-60 rounded-xl border border-white/10 p-3 text-xs leading-relaxed text-gray-300 shadow-xl"
            >
              {info}
            </div>
          )}
        </div>
      </div>

      {isEmpty ? (
        <div className="flex h-[180px] items-center justify-center rounded-xl border border-dashed border-white/10">
          <p className="text-xs text-gray-500">{emptyLabel}</p>
        </div>
      ) : (
        children
      )}

      <p className="mt-3 text-xs leading-relaxed text-gray-400">{caption}</p>
    </GlassCard>
  )
}
