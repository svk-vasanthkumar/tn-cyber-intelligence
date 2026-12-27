import { ServiceError, type Services } from '../contracts/service'
import type { Db } from '../../types/domain/models'

// Public prototype credential. No password field is stored in the mock database.
const password = 'Demo@123'
const accounts = new Set([
  'admin_demo',
  'investigator_demo',
  'reviewer_demo',
  'analyst_demo',
])

export function verifyDemo(
  db: Db,
  username: string,
  supplied: string,
): Awaited<ReturnType<Services['authentication']['verify']>> {
  if (typeof username !== 'string') throw new ServiceError('unauthorised')
  const normalized = username.trim().toLowerCase()
  const officer = db.officers.find((row) => row.username === normalized)
  if (!officer?.active || !accounts.has(normalized) || supplied !== password)
    throw new ServiceError('unauthorised')
  const { id, username: name, name: displayName, role, active } = officer
  return {
    officer: { id, username: name, name: displayName, role, active },
    issuedAt: new Date().toISOString(),
    source: 'mock',
  }
}
