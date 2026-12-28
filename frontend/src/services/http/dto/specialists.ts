export interface ApiWebsiteObservation {
  readonly source: string
  readonly timestamp: string | null
  readonly normalizedUrl: string
  readonly host: string
  readonly https: boolean
  readonly tlsVerified: null
  readonly keywords: string[]
  readonly metadata: Record<string, string>
  readonly forms: number
  readonly flags: string[]
  readonly unknown: string[]
  readonly htmlSha256: string | null
}

export interface ApiDomainObservation {
  readonly source: string
  readonly timestamp: string | null
  readonly host: string
  readonly parentEstimate: string | null
  readonly subdomain: string | null
  readonly ageDays: number | null
  readonly nameservers: string[]
  readonly addresses: Record<string, string>
  readonly aliases: string[]
  readonly asn: number | null
  readonly hosting: string | null
  readonly flags: string[]
  readonly unknown: string[]
}

export interface ApiPaymentObservation {
  readonly source: string
  readonly timestamp: string | null
  readonly identifiers: Record<string, string>
  readonly occurrences: Record<string, number>
  readonly walletChecks: Record<string, string>
  readonly keywords: string[]
  readonly uriCount: number
  readonly shared: string[]
  readonly flags: string[]
  readonly unknown: string[]
  readonly accountVerified: null
}

export interface ApiContextObservation {
  readonly mode: 'ollama' | 'fallback' | 'unreported'
  readonly model: string | null
  readonly languageHint: string | null
  readonly inferenceMs: number | null
  readonly fallbackReason: string | null
  readonly inputTruncated: boolean
  readonly jsonValid: boolean | null
  readonly summary: string | null
  readonly category: string | null
  readonly indicators: string[]
  readonly flags: string[]
}

export interface ApiSpecialistBundle {
  readonly complaintRef: string | null
  readonly complaintDescription: string | null
  readonly websites: ApiWebsiteObservation[] | null
  readonly domains: ApiDomainObservation[] | null
  readonly payment: ApiPaymentObservation | null
  readonly context: ApiContextObservation | null
  readonly riskRaw: unknown
  readonly evidenceIds: string[]
  readonly failedAgents: string[]
}
