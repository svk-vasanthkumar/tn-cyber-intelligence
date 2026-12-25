import {
  Palette,
  Type,
  MousePointerClick,
  ListChecks,
  Tags,
  ChartNoAxesColumn,
  Table2,
  PanelsTopLeft,
  Waypoints,
  Activity,
  FileUp,
} from 'lucide-react'
export const sections = [
  ['palette', Palette],
  ['typography', Type],
  ['buttons', MousePointerClick],
  ['forms', ListChecks],
  ['badges', Tags],
  ['stats', ChartNoAxesColumn],
  ['table', Table2],
  ['overlays', PanelsTopLeft],
  ['navigation', Waypoints],
  ['states', Activity],
  ['files', FileUp],
] as const
export type SectionId = (typeof sections)[number][0]
