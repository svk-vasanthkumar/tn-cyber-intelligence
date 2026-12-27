import type {
  Complaint,
  DigitalIndicator,
  DomainDnsRecord,
  DomainTargetResult,
  InfrastructureGroup,
  SpecialistObservation,
} from '../../../types/domain/models'
import { defangIndicator } from '../complaintValidation'
import { resolveDomainFixture } from './fixtures'
import { createObservation, createProvenance } from './provenance'

const SECOND_LEVEL_SUFFIXES = new Set([
  'co.in',
  'gov.in',
  'org.in',
  'co.uk',
  'net.in',
  'ac.in',
])

const BASE_LIMITATIONS = [
  'Offline synthetic RDAP/DNS/TLS fixtures only; no live DNS, RDAP, WHOIS or TLS lookup performed.',
  'Shared documentation IPs or missing certificates are observations, not proof of malicious ownership.',
]

function classifyIp(ip: string): string {
  if (/^127\./.test(ip) || ip === '::1') return 'loopback'
  if (/^(?:192\.0\.2|198\.51\.100|203\.0\.113)\./.test(ip) || /^2001:db8:/i.test(ip))
    return 'documentation'
  if (/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip))
    return 'private'
  return 'global'
}

export function analyzeDomainTargets(params: {
  investigationId: string
  runId: string
  analyzedAt: string
  hostIndicators: DigitalIndicator[]
  complaints: Complaint[]
  complaintIdsByIndicator: Map<string, string[]>
}): {
  targets: DomainTargetResult[]
  sharedInfrastructure: InfrastructureGroup[]
} {
  const analysisMs = Date.parse(params.analyzedAt)
  const capped = params.hostIndicators.slice(0, 50)

  const targets: DomainTargetResult[] = capped.map((indicator, idx) => {
    const host = indicator.normalized.toLowerCase()
    const isIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')
    const flags = new Set<string>()
    let parentEstimate: string | null = null
    let subdomain: string | null = null

    if (!isIp) {
      const labels = host.split('.')
      if (labels.length >= 2) {
        const tail2 = labels.slice(-2).join('.')
        const n = SECOND_LEVEL_SUFFIXES.has(tail2) ? 3 : 2
        if (labels.length >= n) {
          parentEstimate = labels.slice(-n).join('.')
          subdomain = labels.slice(0, -n).join('.') || null
          if (host.includes('xn--')) flags.add('punycode')
          if (labels.length - n >= 3) flags.add('deep_host')
        }
      }
    }

    const fixture = resolveDomainFixture(host)
    const dnsRecords: DomainDnsRecord[] = []
    const addresses: Record<string, string> = {}
    let nameservers: string[] = []
    let aliases: string[] = []

    if (isIp) {
      addresses[host] = classifyIp(host)
    }

    if (fixture) {
      for (const ip of fixture.dns.A ?? []) {
        addresses[ip] = classifyIp(ip)
        dnsRecords.push({ type: 'A', value: ip, classification: addresses[ip] })
      }
      for (const ip of fixture.dns.AAAA ?? []) {
        addresses[ip] = classifyIp(ip)
        dnsRecords.push({ type: 'AAAA', value: ip, classification: addresses[ip] })
      }
      nameservers = [...new Set(fixture.nameservers)].sort()
      for (const ns of nameservers) {
        dnsRecords.push({ type: 'NS', value: ns })
      }
      aliases = [...(fixture.dns.CNAME ?? [])]
      for (const cname of aliases) {
        dnsRecords.push({ type: 'CNAME', value: cname })
      }
      dnsRecords.push(...fixture.extraRecords)
    }

    let ageDays: number | null = null
    if (fixture?.verifiedDate && fixture.registrationDate) {
      const regMs = Date.parse(fixture.registrationDate)
      if (Number.isFinite(regMs) && analysisMs >= regMs) {
        ageDays = Math.floor((analysisMs - regMs) / 86_400_000)
        if (ageDays < 30) flags.add('recent_registration')
      }
    }

    const unknown: string[] = []
    if (ageDays === null) unknown.push('registration')
    if (nameservers.length === 0) unknown.push('nameservers')
    if (Object.keys(addresses).length === 0) unknown.push('addresses')
    if (!fixture?.asn) unknown.push('asn')
    if (!fixture?.hosting) unknown.push('hosting')
    if (!fixture?.tls.available) unknown.push('tls')

    const relatedComplaintIds =
      params.complaintIdsByIndicator.get(indicator.id) ??
      params.complaints.map((c) => c.id)

    const provenance = createProvenance({
      sourceType: fixture ? 'synthetic_fixture' : 'indicator',
      sourceId: indicator.id,
      fixtureId: fixture?.fixtureId ?? null,
      investigationId: params.investigationId,
      agent: 'domain',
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
          id: `${params.investigationId}-DOM-${idx}-${code}`,
          investigationId: params.investigationId,
          runId: params.runId,
          agent: 'domain',
          code,
          category,
          severity,
          titleKey: `specialists.flags.domain.${code}`,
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

    if (flags.has('recent_registration') && ageDays !== null) {
      addObs(
        'recent_registration',
        'registration',
        'warning',
        `Synthetic registration fixture indicates age of ${ageDays} day(s) relative to analysis timestamp.`,
        fixture?.registrationDate ?? null,
      )
    }
    if (ageDays === null && !isIp) {
      addObs(
        'missing_registration',
        'availability',
        'info',
        'Registration timestamp is unavailable; domain age was not invented.',
        defangIndicator(host),
      )
    }
    if (fixture && !fixture.tls.available) {
      addObs(
        'tls_unavailable',
        'tls',
        'info',
        'No synthetic TLS certificate metadata is available for this host.',
        defangIndicator(host),
      )
    }
    if (flags.has('punycode')) {
      addObs(
        'punycode',
        'naming',
        'notice',
        'Hostname contains punycode label prefix (xn--).',
        defangIndicator(host),
      )
    }
    if (flags.has('deep_host')) {
      addObs(
        'deep_host',
        'naming',
        'notice',
        'Hostname contains three or more subdomain labels.',
        defangIndicator(host),
      )
    }

    return {
      targetId: `DOM-TGT-${idx + 1}`,
      indicatorId: indicator.id,
      host,
      parentEstimate,
      subdomain,
      fixtureId: fixture?.fixtureId ?? null,
      fixtureAvailable: Boolean(fixture),
      registrar: fixture?.registrar ?? null,
      registrationDate: fixture?.registrationDate ?? null,
      expirationDate: fixture?.expirationDate ?? null,
      ageDays,
      ageVerified: Boolean(fixture?.verifiedDate && ageDays !== null),
      nameservers,
      addresses,
      aliases,
      dnsRecords,
      asn: fixture?.asn ?? null,
      hosting: fixture?.hosting ?? null,
      tls: fixture?.tls ?? {
        available: false,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        verified: null,
      },
      flags: Array.from(flags).sort(),
      unknown,
      limitations: BASE_LIMITATIONS,
      relatedComplaintIds,
      observations,
      provenance,
    }
  })

  // Shared infrastructure mirroring backend/app/agents/domain.py:relationships()
  const groups = new Map<string, { kind: InfrastructureGroup['kind']; hosts: Set<string> }>()
  const addKey = (kind: InfrastructureGroup['kind'], key: string, host: string) => {
    const entry = groups.get(`${kind}:${key}`) ?? { kind, hosts: new Set<string>() }
    entry.hosts.add(host)
    groups.set(`${kind}:${key}`, entry)
  }

  for (const target of targets) {
    for (const ip of Object.keys(target.addresses)) addKey('ip', ip, target.host)
    for (const ns of target.nameservers) addKey('nameserver', ns, target.host)
    for (const alias of target.aliases) addKey('alias', alias, target.host)
    if (target.asn) addKey('asn', `AS${target.asn}`, target.host)
  }

  const sharedInfrastructure: InfrastructureGroup[] = Array.from(groups.entries())
    .filter(([, entry]) => entry.hosts.size > 1)
    .map(([rawKey, entry]) => ({
      sharedKey: rawKey.slice(rawKey.indexOf(':') + 1),
      kind: entry.kind,
      hosts: Array.from(entry.hosts).sort(),
    }))
    .sort((a, b) => a.sharedKey.localeCompare(b.sharedKey))

  return { targets, sharedInfrastructure }
}
