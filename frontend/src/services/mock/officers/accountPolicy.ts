import type { Officer, OfficerRole } from '../../../types/domain/models'
import { ServiceError } from '../../contracts/service'

export function countActiveAdministrators(officers: readonly Officer[]): number {
  return officers.filter((row) => row.active && row.role === 'administrator')
    .length
}

export function isLastActiveAdministrator(
  officers: readonly Officer[],
  target: Officer,
): boolean {
  return (
    target.active &&
    target.role === 'administrator' &&
    countActiveAdministrators(officers) <= 1
  )
}

/**
 * Mandatory last-administrator and self-deactivation safeguards.
 * Enforced inside transacted mock database mutations, not only in UI controls.
 */
export function assertCanChangeActiveStatus(
  officers: readonly Officer[],
  target: Officer,
  nextActive: boolean,
  actorId: string,
): void {
  if (nextActive) return
  if (target.id === actorId) {
    throw new ServiceError('forbidden', { self: 'deactivation' }, target.id)
  }
  if (isLastActiveAdministrator(officers, target)) {
    throw new ServiceError('conflict', { active: 'lastAdmin' }, target.id)
  }
}

/**
 * Mandatory last-administrator and self-demotion safeguards.
 * Enforced inside transacted mock database mutations, not only in UI controls.
 */
export function assertCanChangeRole(
  officers: readonly Officer[],
  target: Officer,
  nextRole: OfficerRole,
  actorId: string,
): void {
  if (target.role === nextRole) return
  if (
    target.id === actorId &&
    target.role === 'administrator' &&
    nextRole !== 'administrator'
  ) {
    throw new ServiceError('forbidden', { role: 'selfDemotion' }, target.id)
  }
  if (
    target.active &&
    target.role === 'administrator' &&
    nextRole !== 'administrator' &&
    countActiveAdministrators(officers) <= 1
  ) {
    throw new ServiceError('conflict', { role: 'lastAdmin' }, target.id)
  }
}
