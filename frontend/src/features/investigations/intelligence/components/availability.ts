import type { SpecialistAvailability } from '../../../../types/domain/models'

export function availabilityTone(availability: SpecialistAvailability): string {
  switch (availability) {
    case 'available':
      return 'var(--success)'
    case 'fallback':
    case 'insufficient':
      return 'var(--warning)'
    case 'failed':
      return 'var(--error)'
    case 'running':
    case 'waiting':
      return 'var(--info)'
    default:
      return 'var(--muted)'
  }
}
