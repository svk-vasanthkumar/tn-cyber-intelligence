# Connected officer administration

`POST /api/v1/auth/officers` requires an administrator bearer session. It accepts only `username` (3–64 ASCII letters, digits, dots, underscores or hyphens), `password` (14–256 characters and at least 14 after trimming), and `role` (`administrator`, `investigator`, `reviewer`, or `analyst`). A successful `201` returns `{username, role}`. Duplicate usernames return `409`, invalid inputs return `422`, and role denial returns `403`.

`/admin/officers` links to the connected form and the server permission matrix. The form requires a matching password and explicit confirmation. It disables submission during the request, clears password fields after completion, and acknowledges the account only after validating the server response. The account directory, profiles, editing, activation and deactivation, password resets, role changes, and last-administrator checks have no connected API. Mock mode retains the corresponding prototype features.

| Server role rule | Administrator | Investigator | Reviewer | Analyst |
| --- | --- | --- | --- | --- |
| Register complaint, bulk import, extract indicators, start/cancel investigation | Yes | Yes | | |
| Read correlation, specialist results, risk, evidence, reports and dashboard | Yes | Yes | Yes | Yes |
| Verify evidence | Yes | Yes | Yes | Yes |
| Submit officer review | Yes | | Yes | |
| Create officer, read audit | Yes | | | |

The backend applies default GET access to all four roles, default POST access to administrators and investigators, and explicit overrides for review, audit, and officer creation. Bulk pending extraction follows the default POST rule. The workspace applies its own navigation and route permissions. Neither assignment nor per-case ownership is enforced by these endpoints.

See [compatibility and operation inventory](API_MAPPING.md) for proposed extensions.
