import { ServiceError, type Services } from '../contracts/service'
import type { Db } from '../../types/domain/models'
import { verifyDerivedCredential } from './officers/credentials'
import { toPublicOfficer } from './officers/validation'

// Public prototype credential for unmodified seeded demonstration accounts only.
// Newly created and password-reset accounts store PBKDF2-SHA256 derived hashes (no plaintext).
const password = 'Demo@123'
const accounts = new Map([
  ['admin_demo', 'administrator'],
  ['investigator_demo', 'investigator'],
  ['reviewer_demo', 'reviewer'],
  ['analyst_demo', 'analyst'],
] as const)

export const demoProfiles = [...accounts].map(([username, role]) => ({
  username,
  role,
}))
export const demoAccounts: Services['authentication']['demoAccounts'] = () =>
  demoProfiles.map((profile) => ({ ...profile, password }))

export async function verifyDemo(
  db: Db,
  username: string,
  supplied: string,
): Promise<Awaited<ReturnType<Services['authentication']['verify']>>> {
  if (typeof username !== 'string') throw new ServiceError('unauthorised')
  const normalized = username.trim().toLowerCase()
  const officer = db.officers.find((row) => row.username === normalized)
  if (!normalized || !supplied) throw new ServiceError('validation')
  if (!officer) throw new ServiceError('unauthorised')

  const matched = officer.credentialHash
    ? await verifyDerivedCredential(officer, supplied)
    : [...accounts.keys()].some((name) => name === normalized) &&
      supplied === password

  if (!matched) throw new ServiceError('unauthorised')
  if (!officer.active) throw new ServiceError('disabled', undefined, officer.id)
  return {
    officer: toPublicOfficer(officer),
    issuedAt: new Date().toISOString(),
    source: 'mock',
  }
}
