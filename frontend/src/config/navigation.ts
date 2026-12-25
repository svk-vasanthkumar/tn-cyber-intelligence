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
type Permission = 'read' | 'investigate' | 'review' | 'administer'
export type Module = {
  id: string
  path: string
  icon: LucideIcon
  group: Group
  futurePermission: Permission
  parentId?: string
}
export const modules: readonly Module[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    icon: LayoutDashboard,
    group: 'overview',
    futurePermission: 'read',
  },
  {
    id: 'complaints',
    path: '/complaints',
    icon: ClipboardList,
    group: 'complaintsGroup',
    futurePermission: 'read',
  },
  {
    id: 'newComplaint',
    path: '/complaints/new',
    icon: FilePlus,
    group: 'complaintsGroup',
    futurePermission: 'investigate',
    parentId: 'complaints',
  },
  {
    id: 'bulkImport',
    path: '/complaints/import',
    icon: FileUp,
    group: 'complaintsGroup',
    futurePermission: 'investigate',
    parentId: 'complaints',
  },
  {
    id: 'indicators',
    path: '/intelligence/indicators',
    icon: Fingerprint,
    group: 'intelligenceGroup',
    futurePermission: 'read',
  },
  {
    id: 'clusters',
    path: '/intelligence/correlation',
    icon: Layers,
    group: 'intelligenceGroup',
    futurePermission: 'read',
  },
  {
    id: 'graph',
    path: '/intelligence/graph',
    icon: Network,
    group: 'intelligenceGroup',
    futurePermission: 'read',
  },
  {
    id: 'investigations',
    path: '/investigations',
    icon: FolderSearch,
    group: 'investigationGroup',
    futurePermission: 'read',
  },
  {
    id: 'newInvestigation',
    path: '/investigations/new',
    icon: FileSearch,
    group: 'investigationGroup',
    futurePermission: 'investigate',
    parentId: 'investigations',
  },
  {
    id: 'agents',
    path: '/investigations/agents',
    icon: Activity,
    group: 'investigationGroup',
    futurePermission: 'read',
    parentId: 'investigations',
  },
  {
    id: 'riskAssessment',
    path: '/investigations/risk',
    icon: ShieldAlert,
    group: 'investigationGroup',
    futurePermission: 'read',
    parentId: 'investigations',
  },
  {
    id: 'evidence',
    path: '/evidence',
    icon: Archive,
    group: 'caseGroup',
    futurePermission: 'read',
  },
  {
    id: 'reviews',
    path: '/reviews',
    icon: ClipboardCheck,
    group: 'caseGroup',
    futurePermission: 'review',
  },
  {
    id: 'reports',
    path: '/reports',
    icon: Files,
    group: 'caseGroup',
    futurePermission: 'read',
  },
  {
    id: 'officers',
    path: '/admin/officers',
    icon: Users,
    group: 'adminGroup',
    futurePermission: 'administer',
  },
  {
    id: 'audit',
    path: '/admin/audit',
    icon: ScrollText,
    group: 'adminGroup',
    futurePermission: 'administer',
  },
  {
    id: 'systemStatus',
    path: '/admin/system',
    icon: Server,
    group: 'adminGroup',
    futurePermission: 'read',
  },
  {
    id: 'settings',
    path: '/settings',
    icon: Settings,
    group: 'preferencesGroup',
    futurePermission: 'read',
  },
  {
    id: 'help',
    path: '/help',
    icon: CircleHelp,
    group: 'preferencesGroup',
    futurePermission: 'read',
  },
]
export function moduleById(id: string) {
  const module = modules.find((item) => item.id === id)
  if (!module) throw new Error('Unknown module: ' + id)
  return module
}
