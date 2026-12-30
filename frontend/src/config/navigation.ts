import {
  LayoutDashboard,
  ClipboardList,
  FilePlus,
  FileUp,
  Fingerprint,
  Layers,
  Network,
  FolderSearch,
  FileSearch,
  Activity,
  ShieldAlert,
  Archive,
  ClipboardCheck,
  Files,
  Users,
  ScrollText,
  Server,
  Settings,
  CircleHelp,
  Database,
  Globe,
  FileSignature,
  Radar,
  SlidersHorizontal,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
export const groups = [
  'overview',
  'complaintsGroup',
  'intelligenceGroup',
  'investigationGroup',
  'caseGroup',
  'adminGroup',
  'preferencesGroup',
] as const
export type Group = (typeof groups)[number]
import type { Permission } from '../types/domain/models'
export type Module = {
  id: string
  path: string
  icon: LucideIcon
  group: Group
  permission: Permission
  parentId?: string
  primary?: boolean
}
export const primaryModuleIds: readonly string[] = [
  'dashboard',
  'complaints',
  'investigations',
  'clusters',
  'evidence',
  'reviews',
  'reports',
  'monitoring',
  'officers',
  'settings',
  'help',
]
export const modules: readonly Module[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    icon: LayoutDashboard,
    group: 'overview',
    permission: 'read',
  },
  {
    id: 'complaints',
    path: '/complaints',
    icon: ClipboardList,
    group: 'complaintsGroup',
    permission: 'read',
  },
  {
    id: 'newComplaint',
    path: '/complaints/new',
    icon: FilePlus,
    group: 'complaintsGroup',
    permission: 'investigate',
    parentId: 'complaints',
  },
  {
    id: 'bulkImport',
    path: '/complaints/import',
    icon: FileUp,
    group: 'complaintsGroup',
    permission: 'investigate',
    parentId: 'complaints',
  },
  {
    id: 'indicators',
    path: '/intelligence/indicators',
    icon: Fingerprint,
    group: 'intelligenceGroup',
    permission: 'read',
  },
  {
    id: 'clusters',
    path: '/intelligence/correlation',
    icon: Layers,
    group: 'intelligenceGroup',
    permission: 'read',
  },
  {
    id: 'graph',
    path: '/intelligence/graph',
    icon: Network,
    group: 'intelligenceGroup',
    permission: 'read',
  },
  {
    id: 'intelligenceRepository',
    path: '/intelligence/repository',
    icon: Database,
    group: 'intelligenceGroup',
    permission: 'read',
  },
  {
    id: 'investigations',
    path: '/investigations',
    icon: FolderSearch,
    group: 'investigationGroup',
    permission: 'read',
  },
  {
    id: 'newInvestigation',
    path: '/investigations/new',
    icon: FileSearch,
    group: 'investigationGroup',
    permission: 'investigate',
    parentId: 'investigations',
  },
  {
    id: 'agents',
    path: '/investigations/agents',
    icon: Activity,
    group: 'investigationGroup',
    permission: 'read',
    parentId: 'investigations',
  },
  {
    id: 'riskAssessment',
    path: '/investigations/risk',
    icon: ShieldAlert,
    group: 'investigationGroup',
    permission: 'read',
    parentId: 'investigations',
  },
  {
    id: 'websiteIntel',
    path: '/investigations/website-intel',
    icon: Globe,
    group: 'investigationGroup',
    permission: 'read',
  },
  {
    id: 'evidence',
    path: '/evidence',
    icon: Archive,
    group: 'caseGroup',
    permission: 'read',
  },
  {
    id: 'reviews',
    path: '/reviews',
    icon: ClipboardCheck,
    group: 'caseGroup',
    permission: 'review',
  },
  {
    id: 'classifications',
    path: '/reviews/classifications',
    icon: ShieldCheck,
    group: 'caseGroup',
    permission: 'read',
  },
  {
    id: 'reports',
    path: '/reports',
    icon: Files,
    group: 'caseGroup',
    permission: 'read',
  },
  {
    id: 'notices',
    path: '/notices',
    icon: FileSignature,
    group: 'caseGroup',
    permission: 'read',
  },
  {
    id: 'monitoring',
    path: '/monitoring',
    icon: Radar,
    group: 'caseGroup',
    permission: 'read',
  },
  {
    id: 'officers',
    path: '/admin/officers',
    icon: Users,
    group: 'adminGroup',
    permission: 'administer',
  },
  {
    id: 'audit',
    path: '/admin/audit',
    icon: ScrollText,
    group: 'adminGroup',
    permission: 'administer',
  },
  {
    id: 'systemStatus',
    path: '/admin/system',
    icon: Server,
    group: 'adminGroup',
    permission: 'administer',
  },
  {
    id: 'riskConfig',
    path: '/admin/risk-config',
    icon: SlidersHorizontal,
    group: 'adminGroup',
    permission: 'administer',
  },
  {
    id: 'settings',
    path: '/settings',
    icon: Settings,
    group: 'preferencesGroup',
    permission: 'read',
  },
  {
    id: 'help',
    path: '/help',
    icon: CircleHelp,
    group: 'preferencesGroup',
    permission: 'read',
  },
]
export function moduleById(id: string) {
  const module = modules.find((item) => item.id === id)
  if (!module) throw new Error('Unknown module: ' + id)
  return module
}
