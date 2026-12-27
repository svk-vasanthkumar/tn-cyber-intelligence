import type { OfficerRole, Permission } from '../../types/domain/models'

const rules: Record<OfficerRole, readonly Permission[]> = {
  administrator: ['read', 'investigate', 'review', 'administer'],
  investigator: ['read', 'investigate'],
  reviewer: ['read', 'review'],
  analyst: ['read'],
}

export const allows = (role: OfficerRole, permission: Permission) =>
  rules[role]?.includes(permission) === true
