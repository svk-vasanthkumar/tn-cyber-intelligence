import type { Officer } from '../../../types/domain/models'

/**
 * Prototype-only browser credential derivation using Web Crypto PBKDF2-SHA256.
 * Production authentication uses server-side Argon2id (backend/app/core/security.py).
 * Never stores plaintext passwords for newly created or reset accounts.
 */
export const PBKDF2_ITERATIONS = 120_000
const SALT_BYTES = 16
const KEY_BITS = 256

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

export interface DerivedCredential {
  credentialScheme: 'pbkdf2-sha256'
  credentialSalt: string
  credentialIterations: number
  credentialHash: string
  credentialUpdatedAt: string
}

export async function derivePasswordCredential(
  password: string,
): Promise<DerivedCredential> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    KEY_BITS,
  )
  return {
    credentialScheme: 'pbkdf2-sha256',
    credentialSalt: bytesToHex(saltBytes),
    credentialIterations: PBKDF2_ITERATIONS,
    credentialHash: bytesToHex(new Uint8Array(bits)),
    credentialUpdatedAt: new Date().toISOString(),
  }
}

export async function verifyDerivedCredential(
  officer: Pick<
    Officer,
    | 'credentialScheme'
    | 'credentialSalt'
    | 'credentialIterations'
    | 'credentialHash'
  >,
  supplied: string,
): Promise<boolean> {
  if (
    officer.credentialScheme !== 'pbkdf2-sha256' ||
    !officer.credentialSalt ||
    !officer.credentialHash ||
    !officer.credentialIterations ||
    officer.credentialIterations < 10_000
  ) {
    return false
  }
  const saltBytes = hexToBytes(officer.credentialSalt)
  if (!saltBytes) return false
  const saltBuffer = new ArrayBuffer(saltBytes.byteLength)
  new Uint8Array(saltBuffer).set(saltBytes)
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(supplied),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBuffer,
      iterations: officer.credentialIterations,
    },
    keyMaterial,
    KEY_BITS,
  )
  const derivedHex = bytesToHex(new Uint8Array(bits))
  return constantTimeEqualHex(derivedHex, officer.credentialHash)
}
