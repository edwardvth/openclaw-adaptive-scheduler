# Systems → device → Details

Development source patch for [OpenClaw 2026.12.10](https://github.com/openclaw/openclaw/tree/0f68edcaed4adacaf1ce2df4d887bf603949b664/ui/src/pages/systems). Not a plugin or an installation script. In a disposable development worktree at that commit, use patch -p1 --dry-run < /path/to/systems.patch before applying with patch -p1. Never edit the installed Gateway bundle.

The patch inserts a temporary policy editor after the device measurements. It starts Off. Select Personal to preview a 15-minute idle delay or Always-on to ignore activity. The output is a proposed policy, not a saved setting. Drafts live in the details component only. No telemetry collection, remote writes, or execution changes. The adjacent TypeScript file is the same helper embedded in the patch, provided for Node tests.

The preview alone does not persist settings. See the owner RPC follow-on and full-source verification below. Activity enforcement requires a local worker signal, same-host acknowledgement and explicit support for pausing the workload. The UI refresh interval is not a pause mechanism.

## Local owner-to-observer experiment

Run node --test --test-isolation=none *.test.mjs native-check.mjs owner-check.mjs with the pinned distribution. The Systems draft helper feeds a separate synthetic SQLite store scoped to a test Gateway, owner and authorized device. Revisions survive Off to reject stale updates. ownerShadow resolves IDs to per-frame ordinals before replay; mixed Off, inaccessible or missing settings disable comparison for the whole frame. Native order and retries stay unchanged. Only fake IDs and synthetic callbacks are supported.

This does not add a Gateway method or connect the browser. A real implementation must bind identity from authenticated server context and canonical environment IDs, validate current permissions and revision at save, refresh a bounded cache outside dispatch, invalidate on reconnect/revocation, and expose an approved read-only observation event. Never run synchronous SQLite on the dispatch path.

## Isolated Chromium check (development only)

Run `node native/browser-check.mjs` under your resource guard with Node 24, TypeScript 6 (installed locally or set AWB_TS to an absolute path to typescript.js), and Chromium/Edge (set AWB_BROWSER to override detection). Only run trusted patches: this compiles and executes the added TSX, signal setup and English labels from systems.patch, checking helper equality against work-balancer.ts. A disposable browser profile opens about:blank. No running OpenClaw instance is required.

A tiny DOM/signal shim replaces Solid and redraws the fieldset on each synthetic input/change event. The test checks Off, Personal, Always-on, default 15, whole-minute limits 1–1440, device changes and draft loss on reload. The Node test harness, **not** the preview, saves browser drafts to an in-memory ownerStore, restores values and attempts a stale save after a competing edit. There is no Save button, conflict UI, authenticated transport or real device. This does not verify Solid reactivity, focus/typing, page layout, navigation or host behavior.

## Real Solid keyboard check

Under a resource guard, run `cd native/solid && npm ci --ignore-scripts --no-audit --no-fund && node check.mjs` with Node 24 and Chromium/Edge. This separate test pins the compiler, web renderer, signals and solid-js to [the UI's 2.0.0-rc.18 versions](https://github.com/openclaw/openclaw/blob/0f68edcaed4adacaf1ce2df4d887bf603949b664/ui/package.json). It compiles the patch fieldset, labels, signal setup and matching helper with the Solid DOM compiler and bundles them with esbuild. Unlike browser-check.mjs, it uses real Solid reactivity and browser keyboard input via CDP, not a DOM shim or scripted value changes.

Verified in Edge 159: Tab and Shift+Tab focus, arrows, Ctrl+A, invalid zero, Backspace, multi-digit entry and stepping, Enter to switch synthetic rows, and per-device Personal / Always-on / Off isolation. The switch button is test scaffolding. This does not build or typecheck the full app, exercise its sidebar, CSS or authentication, persist settings, or control work.

## Authorization and slot races in native shadow replay

Run the Node command above including owner-check.mjs. Seven revocation cases cover grant preparation, profile, current grant and lifetime checks (before the first call or following a retryable failure). Five slot races cover first-attempt and fallback saturation for session and child inputs, plus total exhaustion. All compare observed vs unobserved traces including cleanup. Three planned candidates let the test distinguish stopping from falling through after revocation.

The hash-pinned Auto selector, grant wrapper, authorization composition and retry loop are real excerpts. The identity, grant provider, lifetime hook invocation inside dispatch, pending counts, session records and hosts are synthetic. This is not a test of authenticated Gateway RPC or real session admission. No full Systems checkout is included; the patch adds preview controls only, not a save endpoint.

## Owner RPC follow-on (review only)

Apply systems.patch then owner-rpc.patch with `patch --batch --fuzz=0 -p1` in disposable development sources at 0f68edcaed4adacaf1ce2df4d887bf603949b664. Reverse in opposite order. Verified on the full source archive below. Load replaces a draft. Save requires a loaded revision and the same device and connection; conflict requires reload. No execution changes.

The appended node.balance.get and node.balance.set descriptors require operator.admin and profile access; set uses control-plane throttling. Both require current, server-attested Control UI admin, a signed device whose paired operator token the Gateway verified at connect (`internal.operatorDeviceTokenIdentity` matching `connect.device.id`, for device-token or shared-token logins), and the canonical Gateway owner profile. Connections without a verified paired device are refused. See [admission](https://github.com/openclaw/openclaw/blob/0f68edcaed4adacaf1ce2df4d887bf603949b664/src/gateway/server/ws-connection/connect-session.ts) and [owner attribution](https://github.com/openclaw/openclaw/blob/0f68edcaed4adacaf1ce2df4d887bf603949b664/src/gateway/gateway-owner-profile.ts). This checks the Gateway owner profile, not separately verified human identity. Review attribution before adoption.

Only gateway or currently paired nodes qualify. One bounded work-balance-<device ID digest>.json per device under the state directory. Lock, compare revision, recheck authority, atomic synchronous write. Never on the placement path. Off retains a revision. Unpairing denies access but re-pairing the same ID can recover the record. Reversing the patch leaves records inert.

Run `node --test --test-isolation=none *.test.mjs native-check.mjs owner-check.mjs native/owner-rpc.test.mjs` with Node 24 and the pinned distribution. Tests execute the two added TS module bodies with substituted imports. Real installed fs-safe JSON and sidecar locks operate on temporary files; Gateway admission, pairing, lock wrapper, mutation authority and transport are fixtures. Cases include anonymous and non-owner rejection, spoofing, revocation, handler recreation, concurrent writes, stale revisions and damaged state.

Under the same guard as the Solid test, run `node native/solid/rpc-source.mjs /path/to/patched-samples > "$PRIVATE_TMP/entry.tsx"` then `node native/solid/rpc-check.mjs "$PRIVATE_TMP/entry.tsx"` with a private scratch directory. Edge 159 passed actual patched controls with a mock controller/transport. The separate native integration test below uses real WebSockets. Review pairing lifecycle and policy before any deployment.

## Full-source verification (isolated, not deployed)

Source: [pinned GitHub archive](https://codeload.github.com/openclaw/openclaw/tar.gz/0f68edcaed4adacaf1ce2df4d887bf603949b664). GitHub reported a verified commit; matched the archive filename and ETag to the pinned URL. Observed archive SHA-256: `858b7cfff3c2d27149f4f6b3adee5ad37d554320848359193d090aa791edd43b`. Windows x64, Node 24.23.0, pnpm 12.15.0.

Use a disposable working directory, private temporary HOME/USERPROFILE, separate OPENCLAW_HOME, OPENCLAW_STATE_DIR and OPENCLAW_CONFIG_PATH, and a clean environment without inherited credentials. Use the resource guard for installation, builds and tests. From the extracted root, with LAB pointing to this repo's native directory:

```sh
git -c core.autocrlf=false apply "$LAB/systems.patch"
git -c core.autocrlf=false apply "$LAB/owner-rpc.patch"
pnpm install --frozen-lockfile --ignore-scripts
pnpm tsgo:ui
pnpm tsgo:core
pnpm --dir ui run build
cp "$LAB/awb.gateway.test.ts" src/gateway/awb.gateway.test.ts
cp "$LAB/e2e/awb.browser.gateway.test.ts" src/gateway/awb.browser.gateway.test.ts
OPENCLAW_TEST_MINIMAL_GATEWAY=1 pnpm exec vitest run --config test/vitest/vitest.gateway-core.config.ts --maxWorkers 1 --reporter verbose src/gateway/awb.gateway.test.ts src/gateway/awb.browser.gateway.test.ts
```

The Control UI build emitted one JS chunk containing node.balance.set. The Gateway test uses the upstream isolated minimal server harness and an ephemeral loopback port. It rejects an unauthenticated connection and a shared-token connection without a device, accepts shared token plus a paired device, signs in again using the newly issued device token, rejects an unpaired node, writes Personal (18 minutes) on the Gateway, rejects stale writes, approves a synthetic paired node via the upstream helpers and saves Always-on there. It closes the server, starts a new server in the same test process, reconnects using the test device and reads both profiles back.

The first authenticated run caught a real bug: [connect-hello.ts](https://github.com/openclaw/openclaw/blob/0f68edcaed4adacaf1ce2df4d887bf603949b664/src/gateway/server/ws-connection/connect-hello.ts) derives recoveryScope for ordinary authenticated operators. It is not a restricted-mode flag. The corrected handler ignores that field and still requires current authorization, a verified paired device, Control UI admin and the canonical owner profile.

**Browser and named non-owner (Dec 20).** `e2e/awb.browser.gateway.test.ts` serves the built Control UI from the in-process loopback Gateway and drives headless Edge with a throwaway profile: open Systems, select the Gateway, open Device details, load, save Personal / 27, reload the page, load Personal / 27 again. The second test configures trusted-proxy auth with an admin role and logs in a named member (`ada@example.test`): admin RPCs succeed, balance get/set are refused. 3/3 tests, `tsgo:core` and `tsgo:ui` passed. The first browser run found a real bug: the Control UI connects with the shared token plus a signed paired device, so the earlier `isDeviceTokenAuth` gate showed the real owner "Profile unavailable". The gate now requires the server-verified paired device identity instead.

Limits: synthetic node; the member received no device token, so member denial on a device-token connection is untested; browser login used a URL token on loopback with silent local pairing, not a remote or proxied login. No real worker, process-level restart, live dispatch or pause enforcement was tested.

### Live shadow observation with disposable jobs (Dec 20)

`node native/shadow-live.mjs OUT.jsonl [needGiB ...]` reads real telemetry read-only: Linux host `/proc/meminfo`, `app.slice` cgroup headroom (Linux overcommit makes CommitLimit meaningless), load average; laptop `lw status --json` (available RAM, commit headroom, CPU, idle). It feeds the existing `samples()` / `snapshot()` / `evaluate()` observer with test-only profiles (laptop Personal 15, Jetson Always-on), submits one no-op job per need through the normal `heavy run` path, and records the shadow pick next to the real placement. It changes no routing, caps or pause policy. Results: `shadow-live-20261220.jsonl`.

- Run 2 (clean): 5/5 agree. Shadow and the scheduler both chose the laptop for 1/2/4/8/12 GiB.
- Run 1 disagreed on 3/5: the scheduler ran the 4/8/12 GiB jobs on the Jetson (~2 GB available) because it believed the laptop was down. The cause was our own lab job exiting with code 3, which `heavy` reads as "laptop offline" (a local lab scheduler quirk, not OpenClaw). The shadow used fresh laptop telemetry (18.7 GB free, idle) and would have kept all three on the laptop. In that state, `heavy`'s Jetson path checks only MemAvailable >= 2 GB, not the declared `--ram`.

10 decisions on two hosts (a Linux ARM board and a Windows laptop), owner idle throughout: not a performance result (the Phase 2 bar is ≥100 eligible decisions). Untested: Personal-mode activity holds with live input, debt from concurrent jobs, reboot invalidation (the laptop has no boot epoch in `lw status`), and anything beyond shadow (no enforcement).
