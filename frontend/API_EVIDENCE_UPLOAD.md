# Connected evidence upload

`POST /api/v1/investigations/{uid}/evidence` accepts JSON with exactly `kind`, `source` and `content_base64`. Source contains 1–250 characters. Decoded content must be nonempty and at most 4 MiB. The backend parses JSON, requires UTF-8 for synthetic HTML, and checks PNG or JPEG signatures for screenshots. Filenames are local to file selection.

Administrator and investigator sessions can upload to completed or partial investigations whose review status is pending. The backend locks the case during the update and returns 409 for all other lifecycle states, including approved and returned reviews. A successful 201 returns existing artifact metadata with the digest of the original bytes. The artifact and `evidence_added` audit event are committed together. Repeated uploads can create distinct artifacts.

The evidence repository offers upload for eligible cases. Choose the kind and file, enter a source without credentials or local paths, and explicitly confirm the upload. The browser compares its SHA-256 with the returned digest, refreshes the manifest, and requests backend integrity verification. Integrity checks establish byte consistency. Use the artifact detail page to download the original bytes.

Cancellation and transport failures can leave the outcome uncertain. Inspect the refreshed manifest for matching source and digest before deciding whether to submit again.
