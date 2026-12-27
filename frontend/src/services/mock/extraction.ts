import type { IndicatorType } from '../../types/domain/models'

export interface ExtractedCandidate {
  type: IndicatorType
  value: string
  normalized: string
  context: string
}

const SOCIAL_DOMAINS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'linkedin.com',
  'youtube.com',
]

const MESSAGING_DOMAINS = [
  't.me',
  'telegram.me',
  'telegram.org',
  'wa.me',
  'chat.whatsapp.com',
  'whatsapp.com',
  'discord.gg',
]

const PATTERNS: Record<
  Exclude<IndicatorType, 'social_profile' | 'messaging_link'>,
  RegExp
> = {
  url: /https?:\/\/[^\s<>"'()]+/gi,
  email: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  upi: /\b[A-Za-z0-9._-]{2,64}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|upi|apl|fbl|example)\b/gi,
  ip_address:
    /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  ethereum_candidate: /\b0x[a-fA-F0-9]{40}\b/g,
  bitcoin_candidate: /\b(?:bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g,
  phone: /(?:\+91[-\s]?)?(?:[6-9]\d{4}[-\s]?\d{5}|XXXXXX[-\s]?\d{3,4})\b/gi,
  domain:
    /\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+(?:example|test|com|net|org|in|co\.in|info|biz|xyz|online|site|shop|app|io|me)\b/gi,
}

function matchesDomain(host: string, domains: readonly string[]): boolean {
  const lower = host.toLowerCase()
  return domains.some((domain) => lower === domain || lower.endsWith('.' + domain))
}

function isIpv4(host: string): boolean {
  const parts = host.split('.')
  if (parts.length !== 4) return false
  return parts.every((part) => {
    if (!/^\d+$/.test(part)) return false
    const n = Number(part)
    return n >= 0 && n <= 255
  })
}

function buildContext(text: string, start: number, end: number): string {
  const from = Math.max(0, start - 28)
  const to = Math.min(text.length, end + 28)
  const snippet = text.slice(from, to).replace(/\s+/g, ' ').trim()
  return (from > 0 ? '…' : '') + snippet + (to < text.length ? '…' : '')
}

function normalizeCandidate(type: IndicatorType, raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;!?)\]}]+$/, '')
  if (!trimmed) return null
  switch (type) {
    case 'url':
    case 'social_profile':
    case 'messaging_link':
      try {
        const parsed = new URL(trimmed)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return null
        }
        return parsed.href.replace(/\/$/, '') === parsed.origin
          ? parsed.origin + '/'
          : parsed.href
      } catch {
        return null
      }
    case 'domain':
      return trimmed.toLowerCase().replace(/\.$/, '')
    case 'email':
    case 'upi':
      return trimmed.toLowerCase()
    case 'ip_address':
      return isIpv4(trimmed) ? trimmed : null
    case 'ethereum_candidate':
      return trimmed.toLowerCase()
    case 'bitcoin_candidate':
      return trimmed
    case 'phone': {
      const cleaned = trimmed.replace(/\s+/g, '')
      return cleaned.toUpperCase()
    }
  }
}

export function extractIndicatorsDeterministic(
  text: string,
): ExtractedCandidate[] {
  const results: ExtractedCandidate[] = []
  const seen = new Set<string>()
  const occupied: [number, number][] = []

  const overlaps = (start: number, end: number) =>
    occupied.some(([s, e]) => start < e && end > s)

  const add = (
    type: IndicatorType,
    value: string,
    start: number,
    end: number,
  ) => {
    const normalized = normalizeCandidate(type, value)
    if (!normalized) return
    const key = type + ':' + normalized
    if (seen.has(key)) return
    seen.add(key)
    results.push({
      type,
      value: value.trim().replace(/[.,;!?)\]}]+$/, ''),
      normalized,
      context: buildContext(text, start, end),
    })
  }

  // 1. Extract URLs and derived hosts / social / messaging links
  for (const match of text.matchAll(PATTERNS.url)) {
    const raw = match[0].replace(/[.,;!?)\]}]+$/, '')
    const start = match.index ?? 0
    const end = start + raw.length
    const normalized = normalizeCandidate('url', raw)
    if (!normalized) continue
    add('url', raw, start, end)
    occupied.push([start, end])

    try {
      const host = new URL(normalized).hostname.toLowerCase()
      if (host) {
        if (isIpv4(host)) add('ip_address', host, start, end)
        else add('domain', host, start, end)
        if (matchesDomain(host, SOCIAL_DOMAINS)) {
          add('social_profile', raw, start, end)
        }
        if (matchesDomain(host, MESSAGING_DOMAINS)) {
          add('messaging_link', raw, start, end)
        }
      }
    } catch {
      /* URL already normalized above. */
    }
  }

  // 2. Extract remaining indicator types without overlapping previously captured spans
  const order: Exclude<IndicatorType, 'url' | 'social_profile' | 'messaging_link'>[] = [
    'upi',
    'email',
    'ip_address',
    'ethereum_candidate',
    'bitcoin_candidate',
    'phone',
    'domain',
  ]

  for (const type of order) {
    for (const match of text.matchAll(PATTERNS[type])) {
      const raw = match[0]
      const start = match.index ?? 0
      const end = start + raw.length
      if (overlaps(start, end)) continue
      add(type, raw, start, end)
      occupied.push([start, end])
    }
  }

  return results
}
