# Local AI setup

Use one backend process on this 8 GB Windows laptop. The installed tn-cyber-ai:latest model is based on qwen2.5:1.5b. The [Modelfile](../Modelfile) documents its settings. The app never pulls or creates a model.

## One-time checks

From the repository root in PowerShell, check installed models. If Ollama is already running, use that instance. Otherwise launch it in a separate PowerShell window with these settings. To apply them to an existing daemon, exit it normally before restarting.

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11434"
$env:OLLAMA_NO_CLOUD = "1"
$env:OLLAMA_NUM_PARALLEL = "1"
ollama serve
```

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11434"
ollama list
ollama ps
```

Only when recreating a missing custom tag on a machine that already has the base model locally, run `ollama create tn-cyber-ai -f .\Modelfile` from the repository root. Skip this on the verified laptop. Never expose the daemon to the LAN. The backend checks loopback model metadata but cannot attest to daemon configuration. Use a trusted daemon and block outbound traffic when handling restricted records.

## API startup

```powershell
Set-Location "S:\S-V-K\SVK Projects\TN-Cyber-Intelligence\backend"
$py = ".\venv\Scripts\python.exe"
$env:TN_OLLAMA_ENABLED = "1"
$env:TN_OLLAMA_MODEL = "tn-cyber-ai"
$env:TN_OLLAMA_PORT = "11434"
$env:TN_OLLAMA_TIMEOUT = "45"
$env:TN_OLLAMA_KEEP_ALIVE = "0"
& $py -m uvicorn main:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

For a fresh checkout follow [the README](../README.md) for dependencies, migration and administrator bootstrap first. Existing users upgrading should install requirements.txt into the venv for uharfbuzz. The environment example is a reference. Set process variables before launch. Login via /docs, then authorize with the returned token. Check GET /api/v1/llm/health, then POST /api/v1/llm/analyze with a synthetic text field. A successful health response checks local registration only. Check mode on every response.

## Inference contract

- Default disabled. Set TN_OLLAMA_ENABLED to 0 and restart for deterministic mode. An untagged name resolves to the installed :latest tag. Cloud markers or missing local model metadata prevent a chat request.
- One nonblocking process lock spans availability checks and one chat call. Concurrent callers immediately get busy fallback. This lock does not coordinate separate workers or unrelated Ollama clients.
- Chat uses CPU, four threads, temperature 0.1, num_ctx 2048 and num_predict 512. The user message contains the first 1,152 UTF-8 bytes, trimmed to a character boundary. Deterministic extraction still sees the complete complaint. No tools, streamed output, remote providers or automatic downloads.
- TN_OLLAMA_TIMEOUT controls chat socket timeout in seconds, clamped to 1–120. The two metadata calls each use three seconds. The workflow allows the configured timeout plus eight seconds. TN_OLLAMA_KEEP_ALIVE accepts 0–300 seconds. Zero requests automatic unloading. Do not assume an interrupted request stops the daemon immediately.
- The model receives a strict JSON schema. Up to 20 verbatim candidate identifiers constrain generation. A second validation pass checks identifiers against the excerpt and examines the summary for newly introduced recognizable identifiers. Case-normalized keys, category aliases and a single JSON code fence are handled. Invalid outputs fall back without another generation. The validator cannot guarantee factual summaries or defeat every prompt injection.
- Model suggestions never change the deterministic score, perform actions or establish guilt. A human must review the original evidence.

## Reproduce verification

Run from backend with the same variables, one command at a time. Stop other workloads first. The first two commands do not call Ollama.

```powershell
& $py -m unittest discover -s tests -v
& $py evaluate_ai.py
& $py evaluate_ai.py --live
& $py live_workflow.py
ollama ps
```

The Windows evaluator checks available physical RAM before each sample, stops below 900 MiB, and waits for model unloading. The workflow command reuses isolated API tests and synthetic fixtures. Neither requires development credentials. See [measurements](AI_EVALUATION.md) and [verification](BACKEND_VERIFICATION.md).
