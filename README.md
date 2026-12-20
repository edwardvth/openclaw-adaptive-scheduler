# Adaptive Scheduler for OpenClaw

**Independent research prototype. No live routing or OpenClaw installation required.**

A laptop can have six free worker slots and still be the wrong place for a job. What if it has only 2.5 GiB of available memory, or someone just started using it?

This lab compares a model of native Auto device selection with a policy that checks memory, commit capacity, activity and eligibility before scoring candidates. It also simulates reservations, queuing, pause/resume and recovery. These are separate experiments, not a replacement for OpenClaw's permission checks or host enforcement.

## Reproduce
Node.js 24, no dependencies. From the repo root:

    node --test *.test.mjs
    node bench.mjs

[Example output](benchmark.json) covers six synthetic new-job scenarios and two microbenchmarks. With 2,500 MiB free, a 1,024 MiB job and a 2,048 MiB floor, the laptop fails the memory check despite spare slots. The lab selects another permitted candidate. Paused jobs stay on their original host. These scenarios do not establish production speedups, crash prevention or real-world placement accuracy.

## Explore
- [Design RFC](RFC.md) · [Next phase](PHASE2.md) · [Draft upstream issue](PROPOSAL.md)
- bench.mjs and fixtures.mjs: sample inputs and side-by-side decisions.
- adapter.mjs: simulated slot baseline, not a native hook. Never import synchronous lab storage into the Gateway.
- shadow.mjs: pure choose function and a single SQLite lab ledger. Use synthetic opaque IDs only. The ledger is unbounded and not a distributed lock.
- rank.mjs and lifecycle.mjs: candidate scoring and state transitions.

The lab uses illustrative 6/4 lane ceilings and a 600-second idle threshold, not proposed universal OpenClaw defaults. Model-assisted development: GPT-6.3 Astra, Claude Haiku and Gemini via AGY. Not affiliated with or endorsed by OpenClaw.
