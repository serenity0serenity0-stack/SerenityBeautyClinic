import React from 'react'

interface CardProps {
  children: React.ReactNode
  className?: string
  interactive?: boolean
  onClick?: () => void
  as?: 'div' | 'section'
}

/** Surface container. Radius, padding, border and elevation come from the tokens. */
export const Card: React.FC<CardProps> = ({ children, className = '', interactive, onClick, as = 'div' }) => {
  const Tag = as as any
  return (
    <Tag onClick={onClick} className={`ds-card ${interactive ? 'ds-card--interactive' : ''} ${className}`}>
      {children}
    </Tag>
  )
}
