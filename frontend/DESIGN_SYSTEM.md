# TN Cyber Intelligence design foundation

**Hackathon Prototype — Demonstration Environment**

This is the Phase 4.2 reference for future screens. The showcase has no application shell, login, real case handling, API client or evidence upload. Only display preferences persist.

## Design references and identity

The supplied reference set includes [Tamil Nadu Police](https://www.police.tn.gov.in/), [Tamil Nadu Government](https://www.tn.gov.in/) and the [National Cyber Crime Reporting Portal](https://cybercrime.gov.in/). Those three pages were unavailable for direct inspection during implementation. The visible accessibility controls, skip link, text sizing and component organisation draw on [UX4G](https://www.ux4g.gov.in/) and [GIGW](https://guidelines.india.gov.in/). These are prototype choices with no certification or official deployment claim.

GovernmentIdentity in src/components/layout renders the text identity, proposal attribution, demonstration notice and utility strip. The original decorative architectural drawing in src/assets/branding/Skyline.tsx is hidden from assistive technology. No seal or police logo is used. If authorised artwork becomes available, record its provenance and usage conditions in that directory, supply a locally imported image through the optional emblem prop, preserve its aspect ratio and provide meaningful alt text only when the artwork adds information. Recheck scaling and both themes.

## Styling

Vite loads Tailwind CSS 4 through @tailwindcss/vite. src/styles/globals.css imports Tailwind, tokens, themes and component rules. Use utility classes for composition and shared custom properties for visual choices. tokens.css defines the rem scale, padding, borders, focus, radii, elevations and control dimensions. themes.css maps semantic roles to values.

| Role | Variable | Light | Dark |
|---|---|---|---|
| Primary | --primary | #12345B | #93C5FD |
| Department | --maroon | #800020 | #E8A0AC |
| Accent | --gold | #C5A059 | #D4B675 |
| Page | --page | #F4F6F9 | #111827 |
| Surface | --surface | #FFFFFF | #1F2937 |
| Text | --ink | #1F2937 | #F3F4F6 |
| Secondary | --secondary | #64748B | #9CA3AF |
| Border | --border | #D1D5DB | #374151 |
| Supporting copy | --muted | #52647A | #BECCDE |
| Focus | --focus-color | #1766BF | #F6C958 |

Use --on-primary and --on-wine for contrasting text. Reserve gold for accents. Use --outline for control edges, --disabled and --disabled-ink for unavailable actions. Success, warning, error, info, critical, high, medium, low and pending have dedicated semantic variables. Icons and translated labels communicate state alongside colour.

## Typography and language

Fontsource provides local Noto Sans Latin and Noto Sans Tamil at 400, 500, 600 and 700. Application title, page, section and subheading sizes are 28, 24, 20 and 18 px equivalents at default scale. Body copy uses 14–16, table text 14 and supporting copy 12–14. Use relative units and allow Tamil lines to grow. The mobile title scales down.

Add each interface string to both src/i18n/locales/en.json and ta.json. The Tamil dictionary is checked against English keys during compilation. Use useTranslation and pass translated labels to components. Translate interface terms and category codes only. Preserve original descriptions, evidence, typed input and filenames. Device file-picker text follows the operating system language.

## Component map

| Module under src/components | Exports and use |
|---|---|
| ui/Controls | Button, IconButton, Input, PasswordInput, Textarea, Select, Checkbox, RadioGroup, Switch, SearchInput, FileUpload, LoadingSpinner |
| ui/Display | Card, StatCard, Divider, StatusBadge, RiskBadge, Alert, EmptyState, ErrorState, Skeleton, ProgressBar |
| ui/Navigation | Breadcrumb, PageHeader, Tabs, Pagination |
| ui/DataTable | DataTable with typed rows and stable keys, FilterBar |
| ui/Overlays | Modal, ConfirmDialog, Drawer, DropdownMenu, Tooltip, Toast |
| common and layout | Preferences, TextSize, LanguageSwitcher, ThemeSwitcher, Section, SectionIndex, GovernmentIdentity |

```tsx
import { Button, Input } from './components/ui/Controls'
import { RiskBadge } from './components/ui/Display'
import { useTranslation } from 'react-i18next'

function Example({ pending }: { pending: boolean }) {
  const { t } = useTranslation()
  return (
    <>
      <Input name="reference" label={t('reference')} required />
      <RiskBadge risk="medium" />
      <Button type="submit" loading={pending}>{t('submit')}</Button>
    </>
  )
}
```

Use an explicit submit type in forms. Provide an accessible label to every icon-only action. Pass error text to a field to connect it to the control. Dialogs take open, title and onClose. ConfirmDialog also requires confirmLabel and onConfirm. Keep the trigger mounted for native focus restoration. Tooltips require a single focusable child that forwards aria-describedby. Provide an accessible name independently of the tooltip. FileUpload exposes a File or null through onFile. The example reads metadata only.

The src/features examples compose these controls. src/config/sections.ts defines the index, src/hooks/useSection.ts tracks the active section and src/pages/Showcase.tsx assembles the page. The twelve synthetic rows use src/services/contracts/sample.ts and src/services/mock/samples.ts. The services/api directory is reserved for a future phase and deliberately has no implementation.

## Preferences and keyboard use

The Zustand store reads tnci.preferences from localStorage. It persists light, dark or system mode, en or ta, 90/100/115 percent text size and the reduced motion choice. The first visit uses light mode. A small synchronous script in index.html applies stored theme, language and text scale before React starts. App subscribes to system appearance changes and sets HTML lang, theme, font size and reduced motion. Hidden token samples expose both palettes to the swatch copy action. If storage is blocked the settings remain usable for the session.

Tab reaches the skip link, preference controls, section links and interactive examples. Use arrow keys and Home/End in menus and tabs. Escape dismisses overlays. Native modal dialogs contain focus. Form validation focuses the first invalid field. Notifications use a live status region. Reduced motion also honours the operating system preference. The WCAG 2.1 AA target requires independent manual assessment.

## Responsive layout

- Above 1200 px the content frame uses 91% of the window up to 1440 px, with a sticky section index.
- At 1200 px and below the side column and gutters narrow.
- At 980 px and below the index becomes a horizontally scrollable list. The architectural drawing is hidden.
- At 740 px and below the masthead stacks, the swatches use two columns and type examples wrap.
- At 600 and 420 px controls and gaps compact further. The table has its own focusable horizontal scrolling region. The page itself should not scroll sideways.

## Verification

Run the Vite command in [README.md](README.md). From another terminal in frontend run the checks below. The browser script needs locally installed Chrome. It uses playwright-core and axe-core only for development.

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:showcase
```

The browser script checks the redirect, eleven sections, copy, all appearance modes, stored preferences, Tamil, forms, filtering, pagination, modal focus return, drawer, confirmation, tabs, toast, progress, retry and the synthetic file chooser. It tests page width at 1920, 1440, 1366, 1024, 768 and 390 px and rejects unexpected external or API requests. Screenshots are written under ignored dist and replaced by a fresh production build. Automated checks cover English light and dark, the preferences dialog and enlarged Tamil mobile. Browser coverage is limited to installed Chrome. Check physical devices, other browser engines, screen readers, high zoom and translations with native speakers before operational reuse.
