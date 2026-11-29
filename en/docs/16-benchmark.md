# 16. Benchmark: Head-to-Head with Claude Code on the Same Model

## Bottom line

With DeepSeek-V4.1-Flash as the model, we compared this project (mini claude) with the official Claude Code on four public benchmarks. **Pass rates differ by at most ±6 points and are within the margin of error — the two perform on par. mini claude costs 27–44% less per task, reads fewer tokens, and finishes faster.**

| Benchmark | Tasks × runs | Claude Code | mini claude | Difference (CC − mini) [95% CI] |
|---|---|---:|---:|---|
| SWE-bench Verified Mini | 46 × 3 | 64.5% | 68.1% | −3.6 [−8.0, +0.7] |
| Terminal-Bench 2.0 | 89 × 1 | 15.7% | 21.3% | −5.6 [−14.6, +3.4] |
| miniF2F-test (Lean 4) | 244 × 1 | 89.8% | 86.9% | +2.9 [+0.4, +5.7] |
| AutomationBench (sample) | 150 × 1 | 42.0% | 42.0% | 0.0 [−8.0, +8.0] |

| Benchmark | Cost per task CC / mini | mini cheaper by | Input tokens per task CC / mini | Median time CC / mini |
|---|---|---:|---|---|
| SWE-bench Verified Mini | $0.196 / $0.121 | 38% | 2.33M / 2.07M | 544 s / 509 s |
| Terminal-Bench 2.0 | $0.098 / $0.055 | 44% | 1.54M / 0.79M | 405 s / 279 s |
| miniF2F-test | $0.053 / $0.032 | 40% | 381k / 211k | 104 s / 103 s |
| AutomationBench | $0.059 / $0.043 | 27% | 1.33M / 0.71M | 371 s / 240 s |

## Setup

| Item | Details |
|---|---|
| mini claude | this repo at commit `a7c6978`, TypeScript version, one-shot `--yolo` mode |
| Claude Code | official 2.1.332 (native binary) |
| Model | `deepseek-v4.1-flash` through the same Anthropic-compatible endpoint for both; Claude Code's small-model and sub-agent model also point to it |
| Harness | [Harbor](https://github.com/harbor-framework/harbor) 0.27.0 (the official Terminal-Bench framework), one Docker container per task |

The four benchmarks:

- **SWE-bench Verified Mini**: a random 50-task subset of SWE-bench Verified (real GitHub issue fixes, 25 django + 25 sphinx). Four sphinx tasks need google.com in their tests and could not be passed even by the reference patch in our network, so 46 tasks remain, each run 3 times.
- **Terminal-Bench 2.0**: 89 real tasks done in a terminal, such as building legacy software, configuring services, and processing data.
- **miniF2F-test**: 244 olympiad-style math problems that require a formal proof accepted by Lean 4. The grader checks that the theorem statement is unchanged, there is no `sorry`, and only standard axioms are used.
- **AutomationBench**: workflow tasks against simulated business systems (CRM, email, spreadsheets, …), graded on the final state. 25 tasks sampled from each of the 6 domains of the 600 public tasks.

## Keeping it fair

- Same model and endpoint; every request's token usage is metered in one place.
- Same turn limit (50 for AutomationBench, as in the official setup; 150 elsewhere) and each benchmark's own time limit. Timeouts count as failures.
- Web tools are disabled for both: WebSearch and WebFetch for Claude Code, `web_fetch` for mini claude. mini claude also has its two plan-mode tools disabled, since nobody approves plans in one-shot mode; the benchmark copy adds a small change that filters tools by name.
- SWE-bench, miniF2F, and AutomationBench run in offline containers that can only reach the model endpoint (see the end of this page for why). Terminal-Bench 2.0 runs online, as on the official leaderboard, because many of its tasks install software or download data.
- Each harness keeps its default request parameters: Claude Code enables adaptive thinking with a 32,000-token output limit; mini claude uses a 16,384-token limit. This is a comparison of two finished products in their default configurations.
- Before each benchmark, grading was validated: reference solutions pass and doing nothing scores 0.

Confidence intervals come from a paired bootstrap over tasks (10,000 resamples). Costs are estimated at DeepSeek's official peak-hour flash prices.

## Where the differences come from

Claude Code outputs noticeably more tokens, consistent with its default adaptive thinking. On miniF2F, which has no time pressure, the extra thinking helps it solve a few more IMO problems. On SWE-bench and Terminal-Bench, which have time limits, the same habit makes it miss the deadline more often: about twice as many timeouts as mini claude (38 vs 16 and 25 vs 13). On AutomationBench both pass the same number of tasks, but Claude Code hits the 50-turn limit 28 times versus 8 for mini claude.

The two solve largely the same tasks. The differences come from a small number of tasks, and mini claude gets there with fewer tokens.

## Limitations

- Only one model was tested. With Claude models, which Claude Code's prompts and tools are tuned for, results may differ.
- SWE-bench covers only django and sphinx; AutomationBench is a 150-task sample.
- DeepSeek models have likely seen miniF2F proofs in training, so absolute miniF2F scores are inflated; use it only to compare the two harnesses.
- The confidence intervals reflect task sampling only; apart from SWE-bench, each task was run once.

## Appendix: two pitfalls we hit

**Some Anthropic-compatible gateways omit the message id in streamed responses.** Claude Code merges consecutive assistant messages that share an id. If the gateway's streamed `message_start` has an empty `id`, the whole conversation collapses into one assistant message and one user message: the prefix cache stops working, cost roughly triples, and the model sees a garbled transcript. mini claude does not rely on message ids and is unaffected. Worth checking when you run Claude Code against non-Claude models.

**With internet access, both agents go looking for the answer.** In an online SWE-bench trial run, both Claude Code and mini claude ran commands like `pip download django==3.2` to fetch newer source that contains the official fix and diff against it; Claude Code also searched GitHub for the fixing commit. The same tasks scored above 92% online and around 70% offline, so all results above come from offline runs. If you evaluate agents yourself, network isolation is a must.
