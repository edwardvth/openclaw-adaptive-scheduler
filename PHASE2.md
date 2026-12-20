# Phase 2: Can a read-only observer explain better placements?

Success means measuring disagreement safely, not routing work. Do not deploy the SQLite lab or turn its reservations into real claims.

## 1. Prove the observation boundary
Pinned [Auto selection](https://github.com/openclaw/openclaw/blob/1fb8d038e7efbe9592cb9d1fae6d8599782d16b5/src/gateway/server-methods/sessions-dispatch.ts#L351-L382) and [retry path](https://github.com/openclaw/openclaw/blob/1fb8d038e7efbe9592cb9d1fae6d8599782d16b5/src/gateway/server-methods/sessions-dispatch.ts#L473-L573). Recheck the latest release and plugin SDK before writing core code. Prefer an existing supported diagnostics event. If insufficient, ask for a narrow opt-in hook. Trace visible worktree subagents separately; do not assume all spawns reach sessions.dispatch. Exclude hidden children, explicit pins, profiles, resumed work and non-slot operations.

Record the real ordered eligible candidates, initial preference and final accepted target or failed outcome separately. Compare only within this set. Preserve all retries and authorization checks. Never add the local machine to a remote-only selection. No session data leaves its existing boundary.

## 2. Telemetry contract
Start with fixture producers. Then, in a consenting dev environment only, sample Linux MemAvailable and applicable cgroup headroom, Windows available physical memory and commit limit minus committed bytes. Report MiB, source, sample age, host boot epoch, monotonic sequence, capability validity, optional CPU and idle eligibility enum. No raw keyboard events, window titles, prompts, stable device IDs or process lists. Collect only through approved host channels. Do not infer activity from online status.

Proposed sampling every 10 seconds; invalidate after 30 seconds. Invalid, future, missing required, expired or conflicting same-sequence readings produce unknown, never a launch signal. Reset on verified reboot. Hash only canonical telemetry, not independently changing scheduler counters. Treat native slot/pending/admission counters as a separate dispatch-time snapshot. Validate against OS readings under idle, pressure, suspend and disconnect. Test idle at 899/900 seconds.

## 3. Stateless observer
Off by default. Copy only bounded sanitized fields into a nonblocking queue (initial cap 256); drop on saturation and count drops. No network, disk, SQLite or awaited observer in dispatch. Catch malformed input before destructuring. Evaluate in a separate consumer without simulated leases, using authoritative net counters once. Unknown demand or unknown unreflected reservations => insufficient evidence, not zero. Preserve host affinity. Correlate retries with ephemeral IDs. Keep local aggregate counts only, expire samples within 24h.

## 4. Proof and decision
- Replay malformed inputs, stale activity, native retries, equal sequence with new slot counts, unavailable telemetry, revoked device, observer crash and full queue. Assert identical native decisions/errors and no duplicate side effects with observer on/off.
- Measure dispatch overhead on identical workloads; proposed gate p95 added time under 1 ms and no synchronous I/O. Report sample count, drops, coverage, queue suggestions, disagreements by reason and initial-vs-final outcomes.
- After separate approval, run a 24–48h read-only pilot. If fewer than 100 eligible decisions, mark inconclusive. Review anonymized examples and false holds. Divergence alone is not an improvement.
- Stop by disabling the observer and discarding buffered samples. No claims to drain. No change to 6/4 caps or existing pause behavior.

Defer host admission, enforcement, automatic migration, dashboard controls and any production enablement. A later phase requires explicit approval, fenced host leases, authoritative accounting and failure-injection evidence.
