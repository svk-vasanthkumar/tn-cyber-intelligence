import { useEffect, useState } from 'react'
import { usePreferences } from '../../../store/preferences'

export interface ChartPalette {
  mode: 'light' | 'dark'
  primary: string
  maroon: string
  gold: string
  info: string
  success: string
  warning: string
  error: string
  critical: string
  high: string
  medium: string
  low: string
  muted: string
  ink: string
  grid: string
  axis: string
  surface: string
  series: readonly string[]
}

const lightPalette: ChartPalette = {
  mode: 'light',
  primary: '#12345b',
  maroon: '#800020',
  gold: '#9c782a',
  info: '#185591',
  success: '#14643f',
  warning: '#884908',
  error: '#a12135',
  critical: '#9d182c',
  high: '#b44c12',
  medium: '#8c6400',
  low: '#186543',
  muted: '#52647a',
  ink: '#1f2937',
  grid: '#dde3eb',
  axis: '#52647a',
  surface: '#ffffff',
  series: [
    '#12345b',
    '#185591',
    '#800020',
    '#14643f',
    '#884908',
    '#52647a',
    '#9c782a',
    '#a12135',
  ],
}

const darkPalette: ChartPalette = {
  mode: 'dark',
  primary: '#93c5fd',
  maroon: '#e8a0ac',
  gold: '#d4b675',
  info: '#9fcbff',
  success: '#86e5ac',
  warning: '#ffca78',
  error: '#ffa3af',
  critical: '#ffa3af',
  high: '#ffb08b',
  medium: '#f7d26f',
  low: '#86e5ac',
  muted: '#beccde',
  ink: '#f3f4f6',
  grid: '#3b495b',
  axis: '#beccde',
  surface: '#1f2937',
  series: [
    '#93c5fd',
    '#86e5ac',
    '#e8a0ac',
    '#f7d26f',
    '#ffb08b',
    '#9fcbff',
    '#d4b675',
    '#ffa3af',
  ],
}

function readDomTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.getAttribute('data-theme') === 'dark'
    ? 'dark'
    : 'light'
}

export function useChartPalette(): ChartPalette {
  const [mode, setMode] = useState<'light' | 'dark'>(readDomTheme)

  useEffect(() => {
    const sync = () => setMode(readDomTheme())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  return mode === 'dark' ? darkPalette : lightPalette
}

export function useChartReducedMotion(): boolean {
  const reduced = usePreferences((state) => state.reduced)
  const [systemReduced, setSystemReduced] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setSystemReduced(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return reduced || systemReduced
}

export function semanticColor(key: string, palette: ChartPalette): string {
  switch (key) {
    case 'critical':
      return palette.critical
    case 'high':
      return palette.high
    case 'medium':
      return palette.medium
    case 'low':
      return palette.low
    case 'completed':
    case 'approved':
    case 'verified':
    case 'available':
    case 'success':
      return palette.success
    case 'partial':
    case 'returned':
    case 'timeout':
    case 'pending':
      return palette.warning
    case 'failed':
    case 'modified':
    case 'unavailable':
    case 'denied':
      return palette.error
    case 'running':
    case 'queued':
    case 'unchecked':
      return palette.info
    case 'cancelled':
    case 'unassessed':
    case 'unclassified':
      return palette.muted
    case 'administrator':
      return palette.maroon
    case 'investigator':
      return palette.primary
    case 'reviewer':
      return palette.success
    case 'analyst':
      return palette.info
    default:
      return palette.primary
  }
}

export function truncateAxisLabel(value: string, maxLength = 18): string {
  if (value.length <= maxLength) return value
  return value.slice(0, maxLength - 1) + '…'
}
