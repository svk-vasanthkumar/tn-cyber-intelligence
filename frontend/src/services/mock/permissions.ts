import type { OfficerRole, Permission } from '../../types/domain/models'

export const ALL_PERMISSIONS: readonly Permission[] = [
  'read',
  'investigate',
  'review',
  'administer',
]

export const PERMISSION_MATRIX: Readonly<
  Record<OfficerRole, readonly Permission[]>
> = {
  administrator: ['read', 'investigate', 'review', 'administer'],
  investigator: ['read', 'investigate'],
  reviewer: ['read', 'review'],
  analyst: ['read'],
}

export const getRolePermissions = (role: OfficerRole): readonly Permission[] =>
  PERMISSION_MATRIX[role] ?? []

export const allows = (role: OfficerRole, permission: Permission) =>
  PERMISSION_MATRIX[role]?.includes(permission) === true
