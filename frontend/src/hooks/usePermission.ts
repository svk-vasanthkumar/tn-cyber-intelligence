import { useAuth } from '../store/auth'
import { allows } from '../services/mock/permissions'
import type { Permission } from '../types/domain/models'

export function usePermission(permission: Permission) {
  const officer = useAuth((state) => state.officer)
  return !!officer && allows(officer.role, permission)
}
