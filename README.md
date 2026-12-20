# OpenClaw Adaptive Work Balancer

OpenClaw Adaptive Work Balancer recommends where to run each background job by weighing each device’s available RAM, CPU headroom, current workload, and user activity to avoid unnecessary overload.

The prototype simulates pausing work when you return to a personal device and resuming it after a configurable idle period, while always-on machines keep working.

## Try it with an AI assistant

> Download https://github.com/edwardvth/openclaw-adaptive-work-balancer into a separate folder, review the files, use Node 24 to run node demo.mjs and the portable tests, then explain the output. Use synthetic inputs only. Don't install a plugin, change OpenClaw settings or touch running agents.

Or run **node demo.mjs** directly from this folder. Edit [devices.json](devices.json) and rerun. No packages, credentials or Gateway required.

| Device profile | On user input | After uninterrupted idle |
|---|---|---|
| Personal (default) | Pause managed background work on the next activity sample; block new starts | Resume on that device after 15 minutes by default (1–1440 whole minutes) if still eligible |
| Always-on | Ignore activity; no idle signal needed | No activity delay; same memory, permission and concurrency checks |

The demo models a personal PC and an always-on server. The host supplies seconds since last input; new input resets that count. Missing or stale personal activity holds work. Paused jobs keep their original host and reservation. Disconnection requires reconciliation, not an automatic retry elsewhere.

This is a simulation, not a skill or installable extension. It does not watch input, suspend processes or affect real agents. Use the third argument to new Shadow(path, weights, profiles) for trusted device-ID settings; use samples(profiles) for the observer with ephemeral ordinal keys. Keep profiles identical across clients. Hardware type controls placement restrictions, not activity policy.

**Independent research prototype. No live routing or OpenClaw installation required.**

A laptop can have six free worker slots and still be the wrong place for a job. What if it has only 2.5 GiB of available memory, or someone just started using it?

This lab compares a model of native Auto device selection with a policy that checks memory, commit capacity, activity and eligibility before scoring candidates. It also simulates reservations, queuing, pause/resume and recovery. These are separate experiments, not a replacement for OpenClaw's permission checks or host enforcement.

## Reproduce
Node.js 24, no dependencies. From the repo root:

    node --test *.test.mjs
    node bench.mjs

[Example output](benchmark.json) covers six synthetic new-job scenarios and two microbenchmarks. With 2,500 MiB free, a 1,024 MiB job and a 2,048 MiB floor, the laptop fails the memory check despite spare slots. The lab selects another permitted candidate. Paused jobs stay on their original host. These scenarios do not establish production speedups, crash prevention or real-world placement accuracy.

## Explore
- [Native Systems preview](native/README.md) — source patch for device profiles, not live controls.
- [Design RFC](RFC.md) · [Next phase](PHASE2.md) · [Draft upstream issue](PROPOSAL.md)
- bench.mjs and fixtures.mjs: sample inputs and side-by-side decisions.
- adapter.mjs: simulated slot baseline, not a native hook. Never import synchronous lab storage into the Gateway.
- shadow.mjs: pure choose function and a single SQLite lab ledger. Use synthetic opaque IDs only. The ledger is unbounded and not a distributed lock.
- rank.mjs and lifecycle.mjs: candidate scoring and state transitions.

The lab uses illustrative 6/4 lane ceilings and a configurable 15-minute personal idle threshold, not proposed universal OpenClaw defaults. Model-assisted development: GPT-6.3 Astra, Claude Haiku and Gemini via AGY. Not affiliated with or endorsed by OpenClaw.

[Native Auto lab and pressure results](NATIVE.md) — optional pinned installation, no live routing.
