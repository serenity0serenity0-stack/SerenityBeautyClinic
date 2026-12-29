import { useEffect, useState } from 'react'

export interface ChartTheme {
  grid: string
  axis: string
  tooltipBg: string
  tooltipBorder: string
  tooltipText: string
  palette: string[]
  heatBase: string
}

const DARK: ChartTheme = {
  grid: 'rgba(255,255,255,0.10)',
  axis: 'rgba(255,255,255,0.72)',
  tooltipBg: 'rgba(15,15,35,0.95)',
  tooltipBorder: '1px solid rgba(255,255,255,0.12)',
  tooltipText: '#F3F1F7',
  palette: ['#D4AF37', '#B794CE', '#7FB3D5', '#8FD9A8', '#E58FA8', '#C9B458', '#9B8FC7', '#6FB3A0'],
  heatBase: '212,175,55',
}

const LIGHT: ChartTheme = {
  grid: 'rgba(24,24,40,0.12)',
  axis: 'rgba(24,24,40,0.78)',
  tooltipBg: 'rgba(255,255,255,0.98)',
  tooltipBorder: '1px solid rgba(24,24,40,0.14)',
  tooltipText: '#1B1B2F',
  palette: ['#A8842C', '#7C5C97', '#3D7EA6', '#3F8F63', '#B85C77', '#8A7A22', '#6B5FA0', '#3D8A7A'],
  heatBase: '168,132,44',
}

/**
 * The app switches theme by toggling `light`/`dark` on <html>, so the chart
 * colours have to follow that class rather than a React state that only the
 * header owns.
 */
export const useChartTheme = (): ChartTheme => {
  const [isLight, setIsLight] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('light'),
  )

  useEffect(() => {
    const root = document.documentElement
    const sync = () => setIsLight(root.classList.contains('light'))
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return isLight ? LIGHT : DARK
}
