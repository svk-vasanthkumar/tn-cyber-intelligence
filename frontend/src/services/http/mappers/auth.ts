import type { Officer } from '../../../types/domain/models'
import type { BackendSessionInfoDto } from '../dto/auth'

export interface ApiAuthSession {
  readonly accessToken: string
  readonly expiresAt: string
  readonly expiresAtMs: number
  readonly officer: Officer
  readonly issuedAt: string
  readonly source: 'api'
}

/**
 * Maps verified FastAPI SessionInfo into the domain Officer shape.
 * Because FastAPI's Officer model is keyed by username and returns no display name,
 * rank, or department, we set id/username/name strictly to the verified username
 * without fabricating synthetic profile metadata.
 */
export function mapBackendSessionInfo(
  dto: BackendSessionInfoDto,
  username: string,
): ApiAuthSession {
  const normalizedUsername = username.trim()
  const officer: Officer = {
    id: normalizedUsername,
    username: normalizedUsername,
    name: normalizedUsername,
    role: dto.role,
    active: true,
  }
  return {
    accessToken: dto.access_token,
    expiresAt: dto.expires_at,
    expiresAtMs: Date.parse(dto.expires_at),
    officer,
    issuedAt: new Date().toISOString(),
    source: 'api',
  }
}
