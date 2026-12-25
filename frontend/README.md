# TN Cyber Intelligence frontend

Phase 4.3 adds a bilingual officer workspace and prototype navigation around the Phase 4.2 design foundation. Demo content runs locally in the frontend.

From this directory, use Node 22.18 or a compatible version and npm.

```powershell
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the workspace](http://127.0.0.1:5173/dashboard). The root redirects to the dashboard. See [APP_SHELL.md](APP_SHELL.md) for layout, routes and verification. The [showcase](http://127.0.0.1:5173/design-system) is still available. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for component usage, accessibility, layout and verification.
