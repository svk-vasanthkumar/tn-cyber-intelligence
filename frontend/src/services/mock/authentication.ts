import { ServiceError, type Services } from '../contracts/service'
import type { Db } from '../../types/domain/models'

// Public prototype credential. No password field is stored in the mock database.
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

export function verifyDemo(
  db: Db,
  username: string,
  supplied: string,
): Awaited<ReturnType<Services['authentication']['verify']>> {
  if (typeof username !== 'string') throw new ServiceError('unauthorised')
  const normalized = username.trim().toLowerCase()
  const officer = db.officers.find((row) => row.username === normalized)
  if (!normalized || !supplied) throw new ServiceError('validation')
  if (
    !officer ||
    ![...accounts.keys()].some((name) => name === normalized) ||
    supplied !== password
  )
    throw new ServiceError('unauthorised')
  if (!officer.active) throw new ServiceError('disabled', undefined, officer.id)
  const { id, username: name, name: displayName, role, active } = officer
  return {
    officer: { id, username: name, name: displayName, role, active },
    issuedAt: new Date().toISOString(),
    source: 'mock',
  }
}
