import type { DomainDnsRecord, DomainTlsMetadata } from '../../../types/domain/models'

export interface WebsiteFixture {
  fixtureId: string
  html: string
  note: string
}

export interface DomainFixture {
  fixtureId: string
  registrar: string | null
  registrationDate: string | null
  expirationDate: string | null
  verifiedDate: boolean
  nameservers: string[]
  dns: Record<string, string[]>
  extraRecords: DomainDnsRecord[]
  asn: number | null
  hosting: string | null
  tls: DomainTlsMetadata
  note: string
}

/**
 * Deterministic offline HTML fixtures keyed by synthetic URL pattern or group index.
 * Uses only reserved *.example domains and never fetches external resources.
 */
const websiteTemplates: WebsiteFixture[] = [
  {
    fixtureId: 'FIX-WEB-00',
    note: 'Synthetic KYC verification form with password field and external POST action.',
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Urgent Account KYC Update (Synthetic Fixture)</title>
  <meta name="description" content="Synthetic demonstration form requesting verification credentials." />
  <meta http-equiv="refresh" content="30;url=https://relay-0.example/verify" />
</head>
<body>
  <main>
    <h1>Verify your banking KYC immediately</h1>
    <p>Enter your account password and OTP to avoid suspension.</p>
    <form method="post" action="https://collect-0.example/submit">
      <input type="text" name="username" autocomplete="username" />
      <input type="password" name="password" autocomplete="current-password" />
      <button type="submit">Verify Now</button>
    </form>
    <script>/* Inert text only: location.href = 'https://redirect-0.example/done' */</script>
  </main>
</body>
</html>`,
  },
  {
    fixtureId: 'FIX-WEB-01',
    note: 'Synthetic payment confirmation page requesting UPI/card fields.',
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Refund Claim Desk (Synthetic Fixture)</title>
  <meta name="keywords" content="refund,upi,payment,urgent" />
</head>
<body>
  <main>
    <h1>Claim pending refund</h1>
    <form method="post" action="/confirm-refund">
      <input type="text" name="upi" placeholder="handle@example" />
      <input type="text" name="card_number" autocomplete="cc-number" />
      <button type="submit">Proceed to Payment</button>
    </form>
    <a href="https://docs.example/terms">Reference link</a>
  </main>
</body>
</html>`,
  },
  {
    fixtureId: 'FIX-WEB-02',
    note: 'Synthetic neutral informational page with no sensitive form fields.',
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Synthetic Bulletin Page</title>
  <meta name="description" content="Harmless offline fixture page with no login or payment forms." />
</head>
<body>
  <main>
    <h1>Information Notice</h1>
    <p>This synthetic page demonstrates zero detected form flags.</p>
  </main>
</body>
</html>`,
  },
]

export function resolveWebsiteFixture(url: string): WebsiteFixture | null {
  const match = url.match(/case-(\d+)\.example/i)
  if (match) {
    const group = Number(match[1])
    // Intentionally leave group 7 without a fixture so missing-fixture handling is exercised cleanly.
    if (group === 7) return null
    return websiteTemplates[group % websiteTemplates.length]
  }
  if (/\.example/i.test(url)) {
    return websiteTemplates[2]
  }
  return null
}

/**
 * Deterministic synthetic RDAP / DNS / TLS fixtures using ONLY RFC 5737 documentation IPs
 * (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) and reserved *.example domains.
 */
export function resolveDomainFixture(host: string): DomainFixture | null {
  const lower = host.toLowerCase()
  const match = lower.match(/^case-(\d+)\.example$/)
  if (match) {
    const group = Number(match[1])
    // Missing registration date fixture on group 6 to exercise honest unknown age_days
    const missingReg = group === 6
    // Shared infrastructure between group 0 & group 4 (same documentation IP + NS + ASN)
    const ip =
      group === 0 || group === 4
        ? '192.0.2.10'
        : `198.51.100.${10 + group}`
    const ns =
      group === 0 || group === 4
        ? ['ns1.shared-infra.example', 'ns2.shared-infra.example']
        : [`ns1.fixture-${group}.example`, `ns2.fixture-${group}.example`]
    const asn = group === 0 || group === 4 ? 64512 : 64513 + (group % 3)
    const regDate = missingReg
      ? null
      : group % 2 === 0
        ? new Date(Date.UTC(2026, 11, 15)).toISOString() // recent registration relative to 2026-12-27
        : new Date(Date.UTC(2024, 4, 10)).toISOString()
    const expDate = missingReg
      ? null
      : new Date(Date.UTC(2027, 11, 15)).toISOString()
    return {
      fixtureId: `FIX-DOM-0${group}`,
      registrar: missingReg ? null : 'Synthetic Example Registrar Pvt Ltd',
      registrationDate: regDate,
      expirationDate: expDate,
      verifiedDate: !missingReg,
      nameservers: ns,
      dns: {
        A: [ip],
        AAAA: [`2001:db8::${10 + group}`],
        NS: ns,
        ...(group % 3 === 0 ? { CNAME: [`cdn-${group}.example`] } : {}),
      },
      extraRecords: [
        { type: 'MX', value: `mail.fixture-${group}.example` },
        { type: 'TXT', value: 'v=spf1 -all (synthetic fixture)' },
      ],
      asn,
      hosting: missingReg ? null : `Synthetic Doc-Net AS${asn}`,
      tls:
        group === 5
          ? {
              available: false,
              issuer: null,
              subject: null,
              validFrom: null,
              validTo: null,
              verified: null,
            }
          : {
              available: true,
              issuer: 'Synthetic Fixture CA (unverified)',
              subject: `CN=${lower}`,
              validFrom: new Date(Date.UTC(2026, 11, 1)).toISOString(),
              validTo: new Date(Date.UTC(2027, 2, 1)).toISOString(),
              verified: null,
            },
      note: 'Offline RFC 5737 documentation fixture; no live DNS, RDAP, WHOIS or TLS lookup performed.',
    }
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(lower)) {
    return {
      fixtureId: `FIX-IP-${lower.replaceAll('.', '-')}`,
      registrar: null,
      registrationDate: null,
      expirationDate: null,
      verifiedDate: false,
      nameservers: [],
      dns: { A: [lower] },
      extraRecords: [],
      asn: 64512,
      hosting: 'Synthetic Documentation Range (RFC 5737)',
      tls: {
        available: false,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        verified: null,
      },
      note: 'Synthetic IP metadata only; geolocation and ISP ownership are not attributed.',
    }
  }
  return null
}
