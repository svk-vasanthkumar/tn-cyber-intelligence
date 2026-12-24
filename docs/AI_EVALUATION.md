# Local AI evaluation

Tested tn-cyber-ai:latest on the supplied i5-1135G7, 8 GB Windows laptop. All inputs were synthetic. The [six labelled examples](../backend/tests/multilingual.json) include two cases per language, one URL/email pair and one phone/UPI pair. This is a small development check. The examples overlap the deterministic rules and informed prompt changes. Results do not establish general accuracy.

## Sequential live measurements

The first development pass used schema validation without a candidate enum. All six responses parsed, but three failed identifier grounding, one in each language. The application returned fallback in those cases. Grounding rejection can include a malformed or partial identifier and is not itself proof of invention. The initial chat times in fixture order were 8.890, 7.829, 7.223, 7.625, 7.584 and 8.610 seconds. All unloaded.

The final pass constrained identifier selection to extracted candidates and clarified the instructions. The table reports only this pass. Each model was absent from /api/ps before inference and unloaded afterwards. Windows file caches may still have been warm. No resident-model or stress benchmark was run.

| ID | Language | Rule check ms | Chat ms | Available MiB before / after | AI identifiers | Expected flags found | Extra flags | Summary cue |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | English | 30.90 | 7845 | 1356 / 1574 | 2/2 | 1/2 | 1 | yes |
| 2 | English | 0.66 | 7687 | 1574 / 1606 | 2/2 | 1/1 | 1 | yes |
| 3 | Tamil | 1.05 | 7717 | 1606 / 1691 | 1/2 | 1/2 | 0 | no |
| 4 | Tamil | 0.68 | 8249 | 1688 / 1794 | 2/2 | 1/1 | 0 | no |
| 5 | Tanglish | 0.56 | 7144 | 1794 / 1809 | 2/2 | 1/2 | 1 | yes |
| 6 | Tanglish | 0.61 | 7139 | 1809 / 1838 | 2/2 | 1/1 | 0 | no |

First cold request 7.845 s. Six cold requests averaged 7.630 s, median 7.702 s, range 7.139–8.249 s. Chat timings measure client elapsed time around payload creation and the non-streaming HTTP chat operation. Metadata checks, unloading confirmation and the rest of the investigation are excluded. Rule checks include fallback generation and independent extraction for comparison. First use includes initialization. RAM is system-wide available memory sampled with GlobalMemoryStatusEx, not peak usage or model footprint. Other processes affect it.

## Quality comparison

| Measure | Deterministic | Model selection | Hybrid workflow |
|---|---:|---:|---:|
| Correct identifiers / expected | 12/12 | 11/12 | 12/12 |
| Micro precision | 100% | 100% | 100% |
| Micro recall | 100% | 91.7% | 100% |
| Micro F1 | 100% | 95.7% | 100% |
| Correct category | 6/6 | 6/6 | 6/6 |
| Flags TP / FP / FN | 9 / 0 / 0 | 6 / 3 / 3 | 6 / 3 / 3 |
| Flag F1 | 100% | 66.7% | 66.7% |
| Summary keyword present | 6/6 | 3/6 | 3/6 |

Each complaint is evaluated using sets of exact identifiers. Precision is TP/(TP+FP), recall is TP/(TP+FN), F1 is 2TP/(2TP+FP+FN). Hybrid uses original deterministic identifiers plus accepted suggestions, and the returned context for category, flags and summary. The model selects from candidates, so this cannot measure independent discovery. The deterministic and hybrid outputs covered all three URLs, three emails, three phones and three UPIs. The model missed one item in the Tamil URL/email pair. The aggregate run did not retain which member. Phone and UPI selection was complete.

All six final responses were valid JSON after parsing, accepted by the schema and grounding checks, with no fallback. The measured unsupported identifier rate was 0/11. The summary checker found no additional recognizable unsupported identifiers. The three extra flags were unsupported by the labels. Free-text factual hallucinations were not independently graded. A summary cue only measures whether an OTP or advance-fee expression is present. The deterministic excerpt copies the source. Neither that score nor the taxonomy match establishes summary fidelity.

**Tamil reliability remains unproven.** Both Tamil summaries missed the expected cue. Tanglish matched one of two. Keep the source, deterministic evidence and officer review visible. Expand to independently labelled holdout data before deployment.
