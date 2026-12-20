# Native Auto lab — Dec 19 ET request, Dec 20 UTC verification

**Lab only; live result inconclusive (0/100 eligible real decisions).** No production edits, deployment, routing, scheduler, background collector, paid service or publication. Do not promote these numbers into a performance claim.

## Reproduce

Node 24.23.0, installed OpenClaw 2026.12.10 (0f68edc). Set OPENCLAW_DIST to the package dist directory if not adjacent to global Node modules. Exact bundle hashes required; do not relax them on version drift. The ordinary portable suite remains independent.

    node --max-old-space-size=24 --test --test-isolation=none *.test.mjs native-check.mjs
    node --max-old-space-size=24 pressure.mjs --strict
    node --max-old-space-size=24 pressure.mjs
    node linux-sample.mjs

Baseline 21 tests; final 31 passed. Seed 12192026, 500 batches of four overlapping promises, four fictitious remote devices per attempt. Simulated pressure only, not actual host load or distributed arbitration. Counters reproduced exactly on second runs (timing varies). JSON: run1 strict; run2 revised.

## What is native

native-lab.mjs reads four installed hashed modules; constructs an isolated function from pinned excerpts in memory. Runs actual selectDevicePlacementCandidates, availableWorkerSlots (including reclaimableIdle missed by old adapter), resolveDevicePlacementEligibility, grant wrapper, authorization composition, Auto retry callback, canRetryDeviceDispatch and environment-gone check. Real native ordering by admitted/total, then available minus pending, then ID; no second pending deduction. No installed code is edited. Synthetic registry, inventory, command authority, destinations, grant/service callbacks, session and worker responses; not a full Gateway, authorization or real workload test. Two modes:

- Unmodified native order with observer off/on between selector and retries. Ephemeral candidate ordinals and initial order correlated to final success or failure via one callback. No session/device IDs retained by observer. No durable leases, dispatch I/O or awaiting consumer. Only bounded aggregate counters. Disable via stop and clear telemetry with feed.clear().
- Explicit weighted test mode feeds preferred eligible device then safe alternatives in native order (max three) into same native retry body. No local fallback. Unknown demand/debt cannot authorize a suggestion. Excludes non-Auto, pins, hidden, resumed and non-slot operations via trusted fixture flags. Test-only 6/4 ceilings, 900s idle, min(available, commit) less 2048 MiB reserve, unreflected debt and need; rank spare GiB + native net slots + idle CPU fraction, preserving native ties. Different initial order may change which devices fall in first three. No authoritative accounting, freshness recheck of telemetry at each retry, host fencing, or enforcement. Not safe for live routing.

## Iterations

- Saturation regression initially retained 300/300 incomplete observations. Fixed by bounding outstanding plus queued at 256, 60s timeout on unfinished calls, discarding duplicate completions. Saturation test 256 accepted / 44 dropped; separate 300 overlapping cases in groups of four with crashing consumer, 256 isolated errors / 44 drops, identical dispatch traces. Tested revoked candidates, generation change preventing retry, fatal vs retryable errors, release, malformed inputs, stale/future/conflicting telemetry, reboot, changed slots, 899/900, missing debt, cancellation.
- Strict version treated one stale device as an unknown whole decision. Revised skips only devices with unusable telemetry, still abstains on unknown debt or no valid samples. Example: A stale at 31s and B fresh: held before, B afterward. With B debt unknown, still abstain.

|2,000 synthetic attempts|Native|Strict|Revised|
|---|---:|---:|---:|
|Eligible decisions|1963|1963|1963|
|Accepted|1896|896|1013|
|Below modeled reserve on acceptance|972|0|0|
|Active on acceptance|305|0|0|
|Held including abstentions|—|979|853|
|Failed after selection|67|88|97|
|Synthetic avoidable holds|—|118|0|

Reserve and activity counts overlap. Avoidable means a hold with lane space and a fresh safe eligible fixture without a scripted failure; not a measure of real false positives. Revised gained 117 successes but also 9 failures vs strict. Compared to native it accepted 883 fewer; the guardrails intentionally reject many requests and can remove retry alternatives. Zero modeled violations are by construction, not proof of fewer crashes. Independent snapshots can still oversubscribe a real device.

Revised observer: 1963/1963 captured, no drops/errors or off/on trace mismatches (calls, final, grants, releases, errors). Native final differed from first on 183 successful cases. 1073 comparable successful outcomes; 623 final disagreements. Initial suggestions: 461 same, 284 memory, 120 active, 206 score, 39 unavailable; 580 holds, 267 lane limits, 6 unknown. Paired hook microbenchmark (4096 pairs, 4 candidates) p95 added 0.00474 ms vs 1 ms gate; excludes async consumer, not RPC latency.

## Live boundary and next step

No live pilot has run. Only synthetic devices and outcomes are included here.

Installed diagnostic-events-BPcUaJjz.d.ts and latest npm release 2026.12.16 reviewed. [Auto order](https://github.com/openclaw/openclaw/blob/v2026.12.16/src/gateway/server-methods/sessions-dispatch.ts#L331-L366) and [retry outcome](https://github.com/openclaw/openclaw/blob/v2026.12.16/src/gateway/server-methods/sessions-dispatch.ts#L447-L550) not exposed together by [diagnostics](https://docs.openclaw.ai/gateway/opentelemetry/spans-and-events) or [hooks](https://docs.openclaw.ai/plugins/hooks/reference). [Visible spawn](https://github.com/openclaw/openclaw/blob/v2026.12.16/src/agents/tools/sessions-spawn-visible.ts#L490-L566) and its [explicit remote dispatch](https://github.com/openclaw/openclaw/blob/v2026.12.16/src/agents/tools/sessions-spawn-cloud.ts#L7-L42) are not evidence of Auto. No supported live pilot, so none running or scheduled. Need approved opt-in core hook for bounded ordered net candidates, ephemeral attempts/final outcome, trusted independent telemetry and demand/debt producer. Then run a separately authorized 24–48h observation with 100+ eligible real decisions and review failures and false holds before considering any rollout.

## Matched comparison — Dec 20

**Weights add modeled headroom, not a demonstrated reliability or throughput benefit.** Use guarded native order as the control; for minimizing placements with <1 GiB extra room, prefer the narrower reserve rule for further testing. Do not enable either in production.

    node --max-old-space-size=16 matched.mjs
    node --max-old-space-size=16 matched.mjs --validate

Outputs: matched-dev.json and matched-validation.jsonl (per seed plus total). 33 tests passed. Both matched runs reproduced byte-for-byte; original strict and revised counters still match. Development seed 12192026; held out 22301, 39667, 54217, 81281, 99787 (2,000 cases each). Each policy gets a fresh copy of the same fixture, exact same native eligibility, telemetry, debt, activity, memory and lane gates, and up to three native attempts. The runner asserts identical order before filtering and hold reasons, checks the safe set and retry plans independently, and verifies every discordant acceptance is opposite a fatal error. Only first preference changes; remaining safe candidates stay in native order, subject to the same cap. These are independent snapshots, not a longitudinal allocation simulation.

- Guarded: native order filtered to safe candidates. Unlike the earlier raw native column it applies every protection.
- Weighted: same revised formula as above.
- Reserve: if native first safe host has less than 1024 MiB extra after demand, debt and the existing 2048 MiB floor, promote the first safe host with at least 1024 extra. Otherwise leave order unchanged. No extra holds or use of future outcomes; threshold fixed before validation. This tests whether targeting thin margins avoids unnecessary order changes.

Development: 1,963 eligible, 853 held. Guarded accepted 1,016 vs weighted 1,013 (3 wins/6 losses), reserve 1,014 (0/2). Guarded failures: 30 entirely revoked, 41 retry-only, 6 mixed and 17 fatal. Weighted had 20 fatal and reserve 19, otherwise identical counts. The earlier increase from 88 to 97 weighted failures also included 126 newly attempted decisions; it did not isolate ordering.

Held out: 10,000 cases, 9,850 eligible, 4,467 held identically, 5,383 attempted, 2,418 with multiple safe options.

|Metric|Guarded native|Weighted|Reserve|
|---|---:|---:|---:|
|Accepted|4923|4936|4923|
|Wins/losses vs guarded|—|26/13|9/9|
|Fatal|108|95|108|
|Revoked only / retry-only / mixed|153/189/10|153/189/10|153/189/10|
|First preference changed|0|1197|537|
|Both accepted vs guarded|4923|4910|4914|
|Mean extra MiB gained on jointly accepted pairs|0|248|164|
|Net fewer thin placements on those pairs|0|291|397|
|Mean net slots difference on those pairs|0|+0.10|−0.02|
|Mean admitted sessions difference on those pairs|0|+0.54|+0.19|

All five held-out seeds reduced thin placements more with reserve than weights. The synthetic fatal flags are random, hidden from scoring and terminate retries. Weighted acceptance changed sign between development and validation; the +13 held-out difference is not evidence of predictive power. Higher admitted counts indicate a tradeoff against native balancing, not measured long-term unfairness. These headroom metrics describe the selection inputs themselves, not actual peak usage, OOMs, runtime or user experience. Next step remains an approved observation point and real demand/outcome measurements; no live pilot or background job.
