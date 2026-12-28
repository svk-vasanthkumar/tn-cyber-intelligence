/**
 * Authentication transport foundation for Phase 5.2.
 * Never reads mock sessionStorage identifiers as real bearer tokens.
 */
export interface TokenProvider {
  getToken(): string | null
  getEpoch?(): number
  onUnauthorized?(status: number, requestEpoch?: number): void
}

export const nullTokenProvider: TokenProvider = {
  getToken: () => null,
}
