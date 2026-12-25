# TN Cyber Intelligence frontend

Phase 4.2 is a bilingual design-system demonstration with synthetic data. It runs independently of FastAPI and Ollama.

From this directory, use Node 22.18 or a compatible version and npm.

```powershell
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the showcase](http://127.0.0.1:5173/design-system). The root redirects here. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for component usage, accessibility, layout and verification.
