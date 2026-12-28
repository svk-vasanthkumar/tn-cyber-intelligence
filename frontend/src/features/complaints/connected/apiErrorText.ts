import { ServiceError } from '../../../services/contracts/service'
import { ApiError } from '../../../services/http/errors'
import type { OfficerRole } from '../../../types/domain/models'

export function canMutateApiData(role: OfficerRole | undefined): boolean {
  return role === 'administrator' || role === 'investigator'
}

export function apiErrorTranslationKey(error: unknown): string {
  if (error instanceof ApiError) return apiErrorTranslationKey(error.toServiceError())
  if (error instanceof ServiceError) {
    switch (error.code) {
      case 'unauthorised':
        return 'apiData.errors.unauthorised'
      case 'forbidden':
        return 'apiData.errors.forbidden'
      case 'not_found':
        return 'apiData.errors.notFound'
      case 'conflict':
        return 'apiData.errors.conflict'
      case 'validation':
      case 'bad_request':
        return 'apiData.errors.validation'
      case 'rate_limited':
        return 'apiData.errors.rateLimited'
      case 'timeout':
        return 'apiData.errors.timeout'
      case 'cancelled':
        return 'apiData.errors.cancelled'
      case 'unavailable':
        return 'apiData.errors.unavailable'
      default:
        return 'apiData.errors.generic'
    }
  }
  return 'apiData.errors.generic'
}

/** Neutralize spreadsheet formula prefixes in exported CSV cells. */
export function sanitizeCsvCell(raw: string): string {
  const value = String(raw ?? '')
  const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value
  if (/[",\r\n]/.test(safe)) {
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  return safe
}

export function triggerTextDownload(
  content: string,
  fileName: string,
  mimeType: string,
) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
