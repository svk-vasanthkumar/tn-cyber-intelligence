import {
  agentNames,
  categories,
  type Db,
  type DigitalIndicator,
  type Complaint,
  type InvestigationStatus,
  type OfficerRole,
} from '../../types/domain/models'
import { sha256 } from './digest'

export const districts = [
  'Chennai',
  'Coimbatore',
  'Madurai',
  'Salem',
  'Tiruchirappalli',
  'Tirunelveli',
  'Erode',
  'Thanjavur',
]
const roles: OfficerRole[] = [
  'administrator',
  'investigator',
  'reviewer',
  'analyst',
]
const usernames = [
  'admin_demo',
  'investigator_demo',
  'reviewer_demo',
  'analyst_demo',
]
const names = ['Demo Aadhira', 'Demo Ilan', 'Demo Nila', 'Demo Yazhan']
const narratives = [
  [
    'A caller claimed to be from my bank and asked for account details.',
    'வங்கியிலிருந்து அழைப்பதாகக் கூறி கணக்கு விவரங்களைக் கேட்டனர்.',
    'Bank-la irundhu call pannrom nu account details kettaanga.',
  ],
  [
    'A message asked me to update KYC through a link.',
    'இணைப்பு மூலம் KYC விவரங்களைப் புதுப்பிக்கச் சொன்னார்கள்.',
    'Link-la KYC update panna solli message vandhuchu.',
  ],
  [
    'A group promised guaranteed returns and requested an investment deposit.',
    'உறுதியான லாபம் தருவதாகக் கூறி முதலீட்டுத் தொகையைக் கேட்டனர்.',
    'Guaranteed return nu solli deposit kettaanga.',
  ],
  [
    'A recruiter requested an interview registration fee.',
    'நேர்முகத் தேர்வுக்கான பதிவுக் கட்டணம் கேட்டனர்.',
    'Interview registration fee pay panna sonnaanga.',
  ],
  [
    'A seller requested advance payment for a product that was never delivered.',
    'வழங்கப்படாத பொருளுக்கு விற்பனையாளர் முன்பணம் கேட்டார்.',
    'Product delivery varala; seller advance payment kettaaru.',
  ],
  [
    'A lookalike profile impersonated my friend and requested money.',
    'நண்பரைப் போல போலிக் கணக்கில் பணம் கேட்டனர்.',
    'Friend maadhiri fake profile-la panam kettaanga.',
  ],
  [
    'A caller threatened arrest unless I made a transfer.',
    'பணம் அனுப்பாவிட்டால் கைது செய்வதாக ஒருவர் மிரட்டினார்.',
    'Transfer pannalana arrest pannuvom nu mirattinaanga.',
  ],
  [
    'A loan advertiser requested a processing fee before approval.',
    'கடன் ஒப்புதலுக்கு முன் செயலாக்கக் கட்டணம் கேட்டனர்.',
    'Loan approve panna processing fee venum nu sonnaanga.',
  ],
  [
    'An unknown messaging account sent a fake prize claim link.',
    'அறிமுகமில்லாத கணக்கிலிருந்து போலிப் பரிசு இணைப்பு வந்தது.',
    'Unknown account-la fake prize link anuppinaanga.',
  ],
]
const when = (day: number) => new Date(Date.UTC(2026, 0, 1 + day)).toISOString()
export const riskLevel = (score: number) =>
  score >= 75
    ? 'critical'
    : score >= 50
      ? 'high'
      : score >= 25
        ? 'medium'
        : 'low'

export async function seed(): Promise<Db> {
  const db: Db = {
    officers: roles.map((role, i) => ({
      id: 'OFF-' + i,
      username: usernames[i],
      name: names[i],
      role,
      active: true,
    })),
    complaints: [],
    indicators: [],
    occurrences: [],
    clusters: [],
    investigations: [],
    executions: [],
    findings: [],
    risk: [],
    evidence: [],
    contents: [],
    reviews: [],
    reports: [],
    audit: [],
    notifications: [],
    system: [],
  }
  for (let i = 0; i < 40; i++) {
    const group = i % 8
    const label = String(i + 1).padStart(3, '0')
    const related: DigitalIndicator[] = [
      {
        id: 'HOST-' + group,
        type: 'domain',
        normalized: 'case-' + group + '.example',
      },
      {
        id: 'IP-' + group,
        type: 'ip_address',
        normalized: '192.0.2.' + (group + 10),
      },
      {
        id: 'URL-' + i,
        type: 'url',
        normalized: 'https://case-' + group + '.example/sample-' + label,
      },
      {
        id: 'MAIL-' + i,
        type: 'email',
        normalized: 'case-' + label + '@example.test',
      },
      {
        id: 'UPI-' + group,
        type: 'upi',
        normalized: 'fictional-demo-' + group + '@example',
      },
      ...(i < 8
        ? [
            {
              id: 'PHONE-' + i,
              type: 'phone' as const,
              normalized: '+91-XXXXXX-' + label,
            },
          ]
        : []),
    ] as const
    const complaint: Complaint = {
      id: 'C-' + label,
      reference: 'TN-DEMO-' + label,
      description:
        narratives[i % categories.length][(i + Math.floor(i / 9)) % 3] +
        ' ' +
        related.map((item) => item.normalized).join(' '),
      category: categories[i % categories.length],
      district: districts[group],
      language: (['en', 'ta', 'tanglish'] as const)[
        (i + Math.floor(i / 9)) % 3
      ],
      source: 'synthetic',
      status: 'extracted',
      createdAt: when(i),
    }
    db.complaints.push(complaint)
    for (const entry of related) {
      if (!db.indicators.some((item) => item.id === entry.id))
        db.indicators.push(entry)
      db.occurrences.push({
        id: complaint.id + '-' + entry.id,
        complaintId: complaint.id,
        indicatorId: entry.id,
        value: entry.normalized,
        createdAt: complaint.createdAt,
      })
    }
  }
  for (let group = 0; group < 8; group++) {
    db.clusters.push({
      id: 'CLU-' + group,
      complaintIds: db.complaints
        .filter((_, i) => i % 8 === group)
        .map((item) => item.id),
      indicatorIds: ['HOST-' + group, 'IP-' + group, 'UPI-' + group],
    })
  }
  const statuses: InvestigationStatus[] = [
    'completed',
    'completed',
    'completed',
    'completed',
    'completed',
    'completed',
    'completed',
    'partial',
    'completed',
    'partial',
    'running',
    'queued',
  ]
  for (const [i, status] of statuses.entries()) {
    const id = 'INV-' + i
    const createdAt = when(40 + i)
    const investigationId = id
    db.investigations.push({
      id,
      scope:
        i < 8
          ? { kind: 'complaint', complaintId: db.complaints[i].id }
          : { kind: 'cluster', clusterId: db.clusters[i - 8].id },
      status,
      investigatorId: 'OFF-1',
      createdAt,
      updatedAt: createdAt,
    })
    const terminal = status === 'completed' || status === 'partial'
    const executed = terminal
      ? agentNames
      : status === 'running'
        ? agentNames.slice(0, 3)
        : []
    for (const [j, agent] of executed.entries()) {
      const state =
        status === 'running' && j === 2
          ? 'running'
          : status === 'partial' && agent === 'context'
            ? 'timeout'
            : 'completed'
      db.executions.push({
        id: id + '-' + agent,
        investigationId,
        agent,
        status: state,
        attempts: 1,
        startedAt: createdAt,
        elapsedMs: state === 'running' ? null : 30 + j * 10,
      })
    }
    if (!terminal) continue
    for (let index = 0; index < 4; index++) {
      const ref = id + '-E' + index
      const text = 'Synthetic evidence for ' + id + ', exhibit ' + index + '.'
      db.contents.push({ id: ref, text })
      db.evidence.push({
        id: ref,
        investigationId,
        sourceReference: 'fixture/' + ref,
        contentReference: ref,
        kind: 'synthetic_text',
        contentType: 'text/plain',
        bytes: new TextEncoder().encode(text).length,
        sha256: await sha256(text),
        collectedAt: createdAt,
        integrity: 'unchecked',
      })
    }
    const findingId = id + '-F'
    db.findings.push({
      id: findingId,
      executionId: id + '-correlation',
      summary: 'Shared synthetic indicators across complaints.',
      evidenceIds: [id + '-E0'],
      source: 'synthetic',
    })
    const score = 15 + i * 8
    db.risk.push({
      id: id + '-RISK',
      investigationId,
      score,
      level: riskLevel(score),
      flags: [
        {
          findingId,
          reason: 'Demonstration correlation priority',
          points: score,
        },
      ],
      createdAt,
    })
    if (i < 8)
      db.reviews.push({
        id: id + '-REV',
        investigationId,
        reviewerId: 'OFF-2',
        decision: i === 7 ? 'returned' : 'approved',
        comment: 'Synthetic review exercise.',
        createdAt,
      })
    if (i < 6)
      db.reports.push({
        id: id + '-REP',
        investigationId,
        reviewId: id + '-REV',
        classification: 'officer-reviewed',
        summary: 'Demonstration investigation summary.',
        createdAt,
      })
  }
  const events = [
    ...db.complaints.map((item) => [
      'complaint',
      item.id,
      'create',
      item.createdAt,
    ]),
    ...db.investigations.map((item) => [
      'investigation',
      item.id,
      'record-status',
      item.updatedAt,
    ]),
    ...db.reviews.map((item) => [
      'review',
      item.id,
      item.decision,
      item.createdAt,
    ]),
    ...db.reports.map((item) => ['report', item.id, 'prepare', item.createdAt]),
  ]
  db.audit = events.map(([resourceType, resourceId, action, createdAt], i) => {
    const actor = db.officers[resourceType === 'review' ? 2 : 1]
    return {
      id: 'AUD-' + i,
      actorId: actor.id,
      actorRole: actor.role,
      action,
      resourceType,
      resourceId,
      outcome: 'success',
      description: 'Synthetic activity record.',
      createdAt,
    }
  })
  db.notifications = Array.from({ length: 15 }, (_, i) => {
    const kind = (['complaint', 'cluster', 'report'] as const)[i % 3]
    const records =
      kind === 'complaint'
        ? db.complaints
        : kind === 'cluster'
          ? db.clusters
          : db.reports
    return {
      id: 'NOTICE-' + i,
      label: (['sampleComplaint', 'sampleCluster', 'sampleReport'] as const)[
        i % 3
      ],
      resource: { kind, id: records[Math.floor(i / 3)].id },
      read: i >= 3,
      createdAt: when(60 - i),
    }
  })
  db.system = [
    'workspace',
    'storage',
    'complaints',
    'correlation',
    'investigation',
    'evidence',
    'reporting',
    'local-ai',
  ].map((id) => ({
    id,
    status: id === 'local-ai' ? 'unavailable' : 'available',
    simulated: true,
  }))
  return db
}
