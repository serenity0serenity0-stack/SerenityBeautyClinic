import React from 'react'
import { localeForLanguage } from '../../utils/formatCurrency'
import { useTranslation } from 'react-i18next'

interface AnimatedCounterProps {
  value: number
  duration?: number
  suffix?: string
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({ value, suffix = '' }) => {
  const { i18n } = useTranslation()
  return (
    <span>
      {value.toLocaleString(localeForLanguage(i18n.language))}
      {suffix}
    </span>
  )
}
