import type {
  Complaint,
  DigitalIndicator,
  SpecialistObservation,
  WebsiteFormInfo,
  WebsiteTargetResult,
} from '../../../types/domain/models'
import { defangIndicator } from '../complaintValidation'
import { resolveWebsiteFixture } from './fixtures'
import { createObservation, createProvenance } from './provenance'

const URL_KEYWORDS =
  /login|verify|kyc|refund|reward|password|urgent/gi
const REDIRECT_SCRIPT_HINT = /location\s*(?:\.replace|\.href\s*=|=)/i
const PASSWORD_HINT = /password/i
const LOGIN_HINT = /username|login|sign-in/i
const PAYMENT_HINT = /card|cc-number|cvv|upi|payment/i

const BASE_LIMITATIONS = [
  'Offline synthetic fixture inspection only; target URL was not visited.',
  'TLS certificate chain and live server behaviour were not verified.',
  'Presence of a login form, redirect hint or external action is an observation, not proof of fraud.',
]

function safeParseHtml(html: string): Document | null {
  if (typeof DOMParser === 'undefined') return null
  // DOMParser parses into an inert document without executing scripts or fetching remote resources.
  return new DOMParser().parseFromString(html, 'text/html')
}

export function analyzeWebsiteTargets(params: {
  investigationId: string
  runId: string
  analyzedAt: string
  urlIndicators: DigitalIndicator[]
  complaints: Complaint[]
  complaintIdsByIndicator: Map<string, string[]>
  htmlHashes?: Map<string, string>
}): WebsiteTargetResult[] {
  const capped = params.urlIndicators.slice(0, 50)
  return capped.map((indicator, idx) => {
    const rawUrl = indicator.normalized
    let normalizedUrl = rawUrl
    let host = ''
    let https = false
    let parsed: URL | null = null
    const flags = new Set<string>()
    const unknown = ['TLS']
    const keywords = new Set<string>()
    const metadata: Record<string, string> = {}
    const forms: WebsiteFormInfo[] = []
    const externalRefs = new Set<string>()
    const redirectIndicators: string[] = []
    let pageTitle: string | null = null
    let documentLanguage: string | null = null

    try {
      parsed = new URL(rawUrl)
      host = parsed.hostname
      https = parsed.protocol === 'https:'
      normalizedUrl = parsed.toString()
      if (parsed.protocol === 'http:') flags.add('http_only')
      if (parsed.username) flags.add('userinfo')
      if (host.includes('xn--')) flags.add('punycode')
      if (/^[\d.]+$/.test(host) || host.includes(':')) flags.add('ip_host')
      else if (host.split('.').length >= 5) flags.add('deep_host')
      if (/%[a-f0-9]{2}/i.test(rawUrl)) flags.add('encoded')
      if (rawUrl.length > 200) flags.add('long_url')
      const kwMatches = decodeURIComponent(normalizedUrl).match(URL_KEYWORDS)
      if (kwMatches) {
        kwMatches.forEach((m) => keywords.add(m.toLowerCase()))
        flags.add('url_keywords')
      }
    } catch {
      flags.add('malformed_url')
      unknown.push('URL_structure')
    }

    const fixture = resolveWebsiteFixture(normalizedUrl)
    if (!fixture) {
      unknown.push('HTML')
    } else {
      const doc = safeParseHtml(fixture.html)
      if (doc) {
        const titleText = doc.querySelector('title')?.textContent?.trim()
        if (titleText) {
          pageTitle = titleText.slice(0, 250)
          metadata.title = pageTitle
        }
        const htmlLang = doc.documentElement.getAttribute('lang')?.trim()
        if (htmlLang) documentLanguage = htmlLang.slice(0, 32)

        for (const meta of Array.from(doc.querySelectorAll('meta'))) {
          const name = meta.getAttribute('name')?.toLowerCase() ?? ''
          if (name === 'description' || name === 'keywords') {
            metadata[name] = (meta.getAttribute('content') ?? '').slice(0, 500)
          }
          if (meta.getAttribute('http-equiv')?.toLowerCase() === 'refresh') {
            flags.add('meta_refresh')
            redirectIndicators.push(
              `meta_refresh: ${(meta.getAttribute('content') ?? '').slice(0, 140)}`,
            )
          }
        }

        const formEls = Array.from(doc.querySelectorAll('form'))
        formEls.forEach((form, fIdx) => {
          const action = form.getAttribute('action') ?? ''
          const method = (form.getAttribute('method') ?? 'GET').toUpperCase()
          let externalAction = false
          if (action && parsed) {
            try {
              const resolved = new URL(action, parsed.toString())
              if (
                resolved.hostname.toLowerCase() !==
                  parsed.hostname.toLowerCase() ||
                resolved.protocol !== parsed.protocol
              ) {
                externalAction = true
                flags.add('external_action')
                externalRefs.add(defangIndicator(resolved.toString()))
              }
            } catch {
              flags.add('malformed_form_action')
            }
          }
          const fieldCategories = new Set<string>()
          let hasPasswordField = false
          let hasPaymentField = false
          let hasLoginField = false
          const controls = Array.from(
            form.querySelectorAll('input, button, select, textarea'),
          )
          for (const el of controls) {
            const combined = [
              el.getAttribute('type') ?? '',
              el.getAttribute('name') ?? '',
              el.getAttribute('autocomplete') ?? '',
              el.getAttribute('id') ?? '',
            ].join(' ')
            if (PASSWORD_HINT.test(combined)) {
              hasPasswordField = true
              hasLoginField = true
              flags.add('password_field')
              flags.add('login')
              fieldCategories.add('password')
            }
            if (LOGIN_HINT.test(combined)) {
              hasLoginField = true
              flags.add('login')
              fieldCategories.add('login')
            }
            if (PAYMENT_HINT.test(combined)) {
              hasPaymentField = true
              flags.add('payment_form')
              fieldCategories.add('payment')
            }
          }
          forms.push({
            index: fIdx + 1,
            action: action ? defangIndicator(action) : '(self)',
            method,
            externalAction,
            fieldCategories: Array.from(fieldCategories),
            hasPasswordField,
            hasPaymentField,
            hasLoginField,
          })
        })

        for (const anchor of Array.from(doc.querySelectorAll('a[href]'))) {
          const href = anchor.getAttribute('href') ?? ''
          if (!href || !parsed) continue
          try {
            const resolved = new URL(href, parsed.toString())
            if (resolved.hostname.toLowerCase() !== parsed.hostname.toLowerCase()) {
              externalRefs.add(defangIndicator(resolved.toString()))
            }
          } catch {
            /* ignore invalid href */
          }
        }

        for (const script of Array.from(doc.querySelectorAll('script'))) {
          const text = script.textContent ?? ''
          if (REDIRECT_SCRIPT_HINT.test(text)) {
            flags.add('script_redirect_hint')
            redirectIndicators.push('script_redirect_hint (text pattern only; not executed)')
          }
        }
      }
    }

    const relatedComplaintIds =
      params.complaintIdsByIndicator.get(indicator.id) ??
      params.complaints.map((c) => c.id)
    const provenance = createProvenance({
      sourceType: fixture ? 'synthetic_fixture' : 'indicator',
      sourceId: indicator.id,
      fixtureId: fixture?.fixtureId ?? null,
      investigationId: params.investigationId,
      agent: 'website',
      runId: params.runId,
      analysisMethod: fixture ? 'offline_fixture' : 'deterministic_rule',
      analyzedAt: params.analyzedAt,
      complaintIds: relatedComplaintIds,
      indicatorIds: [indicator.id],
    })

    const observations: SpecialistObservation[] = []
    const addObs = (
      code: string,
      category: string,
      severity: SpecialistObservation['severity'],
      description: string,
      excerpt: string | null = null,
    ) => {
      observations.push(
        createObservation({
          id: `${params.investigationId}-WEB-${idx}-${code}`,
          investigationId: params.investigationId,
          runId: params.runId,
          agent: 'website',
          code,
          category,
          severity,
          titleKey: `specialists.flags.website.${code}`,
          description,
          excerpt,
          relatedComplaintIds,
          relatedIndicatorIds: [indicator.id],
          sourceReference: fixture?.fixtureId ?? indicator.id,
          limitations: BASE_LIMITATIONS,
          provenance,
        }),
      )
    }

    if (flags.has('password_field')) {
      addObs(
        'password_field',
        'form_fields',
        'warning',
        'Offline HTML fixture contains a password input field.',
        pageTitle,
      )
    }
    if (flags.has('payment_form')) {
      addObs(
        'payment_form',
        'form_fields',
        'warning',
        'Offline HTML fixture contains payment or card-related input fields.',
        pageTitle,
      )
    }
    if (flags.has('external_action')) {
      addObs(
        'external_action',
        'destination',
        'warning',
        'Form action submits to a different host or scheme than the fixture URL.',
        Array.from(externalRefs)[0] ?? null,
      )
    }
    if (flags.has('meta_refresh') || flags.has('script_redirect_hint')) {
      addObs(
        'redirect_hint',
        'redirect',
        'notice',
        'Static text contains redirect hint patterns (scripts were not executed).',
        redirectIndicators[0] ?? null,
      )
    }
    if (flags.has('http_only')) {
      addObs(
        'http_only',
        'transport',
        'notice',
        'Target URL uses unencrypted http:// scheme.',
        defangIndicator(normalizedUrl),
      )
    }
    if (flags.has('url_keywords')) {
      addObs(
        'url_keywords',
        'keywords',
        'info',
        `URL contains notable keywords: ${Array.from(keywords).sort().join(', ')}.`,
        defangIndicator(normalizedUrl),
      )
    }
    if (!fixture) {
      addObs(
        'html_unavailable',
        'availability',
        'info',
        'No offline synthetic HTML fixture is registered for this target URL.',
        defangIndicator(normalizedUrl),
      )
    }

    return {
      targetId: `WEB-TGT-${idx + 1}`,
      indicatorId: indicator.id,
      url: rawUrl,
      normalizedUrl,
      host,
      https,
      tlsVerified: null,
      fixtureId: fixture?.fixtureId ?? null,
      fixtureAvailable: Boolean(fixture),
      htmlLength: fixture ? fixture.html.length : null,
      htmlSha256: fixture
        ? params.htmlHashes?.get(fixture.fixtureId) ?? null
        : null,
      htmlExcerpt: fixture ? fixture.html.slice(0, 2000) : null,
      pageTitle,
      documentLanguage,
      metadata,
      forms,
      formCount: forms.length,
      externalReferences: Array.from(externalRefs),
      redirectIndicators,
      keywords: Array.from(keywords).sort(),
      flags: Array.from(flags).sort(),
      unknown,
      limitations: [
        ...BASE_LIMITATIONS,
        ...(fixture ? [] : ['HTML source snapshot unavailable for this target.']),
      ],
      observations,
      provenance,
    }
  })
}
