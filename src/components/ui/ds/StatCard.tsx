import React from 'react'
import { Card } from './Card'

interface StatCardProps {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ComponentType<{ size?: number | string; className?: string }>
}

/** KPI tile: label, value, optional hint and icon. Same shape everywhere. */
export const StatCard: React.FC<StatCardProps> = ({ label, value, hint, icon: Icon }) => (
  <Card className="h-full flex flex-col justify-between gap-3">
    <div className="flex items-start justify-between gap-2">
      <p className="ds-label">{label}</p>
      {Icon && (
        <span className="hidden sm:flex items-center justify-center w-8 h-8 rounded-[var(--ds-radius-sm)] bg-[var(--ds-accent-soft)] shrink-0">
          <Icon size={16} className="text-[var(--ds-accent)]" />
        </span>
      )}
    </div>
    <div>
      <div className="ds-value">{value}</div>
      {hint && <p className="text-xs text-[var(--ds-text-faint)] mt-1">{hint}</p>}
    </div>
  </Card>
)
