# Phase 3 backend verification

## Automated checks

The unchanged baseline passed 51 tests in 5.435 seconds. After the changes, 63 tests passed in 10.524 seconds under Python 3.13.9 with ResourceWarning treated as an error. No tests were skipped. Injected workflow failures produce expected warning messages with case ID, agent name and exception class. The automated suite uses mocked Ollama, synthetic records and temporary or in-memory databases. The separate live run below is excluded from that count. pip check passed.

The tests exercise local response validation, unavailable provider, malformed JSON, schema errors, output grounding, bounded prompts, concurrent exclusion, cloud markers, prompt separation, full mocked hybrid and timed-out workflows, multilingual fixtures, CSV/XLSX, duplicate handling, role checks, session expiry, evidence integrity and authorization, cancellation, partial results, dashboard and report generation. The hybrid test distinguishes one chat request from dashboard metadata checks. A model-suggested advance fee without a matching deterministic observation contributed no points.

## Live integration

One separate live API integration test passed in 10.809 seconds using the installed tn-cyber-ai:latest, a temporary SQLite database and two synthetic complaints with supplied HTML and DNS. The client used the real loopback Ollama daemon. No website was visited.

- Ten completed records covered complaint validation, indicator extraction, cross-complaint correlation, website, domain, payment, context, priority, evidence and reporting.
- The context response identified ollama mode, 7592 ms, valid JSON, no truncation and no fallback reason. Model unloading was confirmed.
- The provisional score was 79 (Critical). Contributions were external action 15, HTTP 5, URL keywords 6, shared payment 25, urgency 8 and credential request 20. The score is for triage only.
- Seven collected artifacts verified before the supplemental upload. The investigator could not approve the case. A reviewer approved it. The API returned preliminary and reviewed JSON, a PDF and the updated queue. A deliberately altered test artifact was blocked from download. Temporary data was discarded.
- Timeout fallback and partial failure were tested separately with controlled failures. No live outage was induced.

## Compatibility and data protection

Compared the generated schema to the previous snapshot. All 37 operation definitions across 35 paths were unchanged. Context, Health and Suggestion schemas changed. See [API](API.md) for frontend handling. The public API operations remain root, health and login. Swagger and its schema are also available. No frontend code was changed.

Read-only SQLite integrity checks returned ok before and after. Foreign key checks returned no violations. Counts remained 8 complaints, 15 indicators and 0 cases. No schema migration or bootstrap was needed. The application uses loopback HTTP, no proxy or redirects, no model pull and no model-issued tools. This check is limited to application behavior and cannot certify other processes, the Ollama daemon, or production security.

## Tamil PDFs

The previous renderer escaped all non-ASCII characters. An initial direct font trial produced incorrect combining marks. The final renderer separates Tamil runs and explicitly shapes them with HarfBuzz using Nirmala.ttc on this Windows laptop. Poppler rendering and visual inspection confirmed the two Tamil fixtures in mixed Latin text, including repeated wrapped text. Poppler emitted a Symbol display-font warning but the rendered Tamil samples were legible. Tests cover long text, Tamil runs and missing fonts. Unsupported characters, excessively long unbroken runs and hosts missing the font or shaping support use escapes. Exact text extraction and universal PDF viewer compatibility are unverified. Preserve JSON as the Unicode source.

See [setup and reproduction](AI_SETUP.md) and [the small-sample evaluation](AI_EVALUATION.md).
