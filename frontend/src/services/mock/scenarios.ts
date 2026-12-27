import type { MockConfig } from '../../types/domain/models'
import { ServiceError, type ErrorCode } from '../contracts/service'

const failures = {
  unavailable: 'unavailable',
  validation: 'validation',
  denied: 'forbidden',
  missing: 'not_found',
  duplicate: 'conflict',
  internal: 'internal',
} as const satisfies Record<string, ErrorCode>

export async function simulate(
  config: MockConfig,
  kind: 'read' | 'detail' | 'write' | 'ai' | 'auth',
) {
  if (config.latencyMs)
    await new Promise((resolve) => setTimeout(resolve, config.latencyMs))
  const scenario = config.scenario
  if (scenario === 'validation' || scenario === 'duplicate') {
    if (kind === 'write') throw new ServiceError(failures[scenario])
  } else if (scenario === 'missing') {
    if (kind === 'detail') throw new ServiceError(failures[scenario])
  } else if (scenario === 'denied') {
    if (kind === 'write' || kind === 'auth')
      throw new ServiceError(failures[scenario])
  } else if (scenario === 'unavailable' || scenario === 'internal') {
    throw new ServiceError(failures[scenario])
  }
}
