# Phase 4.3 application shell

Open [the workspace](http://127.0.0.1:5173/dashboard) after starting Vite as described in [the frontend README](README.md).

## Layout and navigation

React Router renders the application pages through one AppShell and its Outlet. The shell mounts inside the session guard. The root sends authenticated officers to the dashboard and guests to sign-in. The independent design-system route retains its own layout.

The compact AppHeader uses GovernmentIdentity and the shared theme, language, text size and accessibility controls. AppSidebar and MobileNavigation both render SidebarNavigation. MainContent renders metadata-driven breadcrumbs, updates the document title and announces route changes. AppFooter links to help and to the settings accessibility section. The profile menu displays the authenticated synthetic officer and includes settings, help, account switching and sign-out.

Edit src/config/navigation.ts to add a module. It supplies stable IDs, paths, groups, icons, optional parent IDs and future permission metadata. Both navigation lists and module route registrations use these entries. Breadcrumbs read React Router handles through useMatches. A future record route can supply a handle and inherit the parent match in a nested route. Add labels in both locale dictionaries. Phase 4.6 uses the permission metadata for route guards, shared sidebar filtering and dashboard links. See [AUTH_RBAC.md](AUTH_RBAC.md).

## Route inventory

| Path | Page |
|---|---|
| `/` | Redirect to dashboard |
| `/dashboard` | Dashboard |
| `/complaints` | All Complaints |
| `/complaints/new` | New Complaint |
| `/complaints/import` | Bulk Import |
| `/intelligence/indicators` | Digital Indicators |
| `/intelligence/correlation` | Correlation Clusters |
| `/intelligence/graph` | Relationship Graph |
| `/investigations` | All Investigations |
| `/investigations/new` | New Investigation |
| `/investigations/agents` | AI Agent Monitor |
| `/investigations/risk` | Risk Assessment |
| `/evidence` | Evidence Repository |
| `/reviews` | Officer Review |
| `/reports` | Investigation Reports |
| `/admin/officers` | Officer Management |
| `/admin/audit` | Audit Logs |
| `/admin/system` | System Status |
| `/settings` | Settings |
| `/help` | Help and Documentation |
| `/notifications` | Demonstration notifications |
| `/access-denied` | Demonstration access-denied state |
| `/design-system` | Phase 4.2 showcase |
| Other paths | Page not found |

## Prototype content

The dashboard presents four illustrative figures, synthetic activity, module links and simulated system information. Business pages use ModulePlaceholder and translated descriptions. Settings apply directly through the shared preferences store. The notification drawer and page share the persisted mock notification service. The list supports a read action, a mark-all action, an unread filter and links back to relevant prototype modules. See [MOCK_ARCHITECTURE.md](MOCK_ARCHITECTURE.md).

The workspace uses local synthetic data, tab-scoped sessions and simulated permissions. Production identity, case data and services remain future integrations.

## Responsive layout and accessibility

The desktop sidebar is 15.5 rem expanded and 4.25 rem collapsed. It scrolls independently when content exceeds the available height. Collapsed labels are available through focusable navigation links and tooltips. At 900 px and below, a native modal drawer provides mobile navigation. Escape and backdrop dismissal restore focus to the opener. Following a link closes the drawer and moves focus to destination content. Background scrolling is blocked while a drawer is open.

The shared Zustand store persists the desktop sidebar choice with theme, language, text scale and reduced motion. The skip link targets the main landmark. Navigation links announce the current page. The shell uses the existing Noto fonts and theme tokens. Browser and axe checks target WCAG 2.1 AA. Manual screen-reader, cross-browser, translation and physical-device reviews remain outstanding.

## Verification

Start Vite on port 5173, then run the following from frontend. The browser checks use installed Chrome.

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:shell
npm.cmd run test:showcase
```

The shell smoke test covers direct routes, active navigation, breadcrumbs, preferences, the officer menu, notifications, mobile focus and overflow at the six requested widths. It rejects API and external requests and runs axe on representative states. The showcase test enters through /design-system after the root redirect changed.

## Phase 4.15 completed workspaces

All administration (`/admin/officers`, `/admin/officers/new`, `/admin/permissions`, `/admin/officers/:officerId`, `/admin/officers/:officerId/edit`, `/admin/audit`, `/admin/audit/:eventId`, `/admin/system`), personal settings (`/settings`), recipient-scoped notifications (`/notifications`), and searchable bilingual Help Centre (`/help`) routes replace prior placeholders. See [ADMINISTRATION.md](ADMINISTRATION.md), [AUDIT_LOGS.md](AUDIT_LOGS.md), and [SYSTEM_MONITORING.md](SYSTEM_MONITORING.md).
