# Systems → device → Details

Development source patch for [OpenClaw 2026.12.10](https://github.com/openclaw/openclaw/tree/0f68edcaed4adacaf1ce2df4d887bf603949b664/ui/src/pages/systems). Not a plugin or an installation script. In a disposable development worktree at that commit, use patch -p1 --dry-run < /path/to/systems.patch before applying with patch -p1. Never edit the installed Gateway bundle.

The patch inserts a temporary policy editor after the device measurements. It starts Off. Select Personal to preview a 15-minute idle delay or Always-on to ignore activity. The output is a proposed policy, not a saved setting. Drafts live in the details component only. No telemetry collection, remote writes, or execution changes. The adjacent TypeScript file is the same helper embedded in the patch, provided for Node tests.

Checked against individual upstream files: patch application, syntax and policy tests. Not built, typechecked or browser-tested in a full OpenClaw checkout. Next: test keyboard navigation and device switches in a development build, bind profiles to authenticated owner-scoped configuration, and add a read-only placement observer. Activity enforcement requires a local worker signal, same-host acknowledgement and explicit support for pausing the workload. The UI refresh interval is not a pause mechanism.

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

Apply systems.patch then owner-rpc.patch with `patch --batch --fuzz=0 -p1` in disposable development sources at 0f68edcaed4adacaf1ce2df4d887bf603949b664. Reverse in opposite order. Verified on individual upstream files, not a full build. Load replaces a draft. Save requires a loaded revision and the same device and connection; conflict requires reload. No execution changes.

The appended node.balance.get and node.balance.set descriptors require operator.admin and profile access; set uses control-plane throttling. Both require current, server-attested Control UI admin, device-token authentication and canonical Gateway owner profile. Shared-token-only connections are unsupported. See [admission](https://github.com/openclaw/openclaw/blob/0f68edcaed4adacaf1ce2df4d887bf603949b664/src/gateway/server/ws-connection/connect-session.ts) and [owner attribution](https://github.com/openclaw/openclaw/blob/0f68edcaed4adacaf1ce2df4d887bf603949b664/src/gateway/gateway-owner-profile.ts). This checks the Gateway owner profile, not separately verified human identity. Review attribution before adoption.

Only gateway or currently paired nodes qualify. One bounded work-balance-<device ID digest>.json per device under the state directory. Lock, compare revision, recheck authority, atomic synchronous write. Never on the placement path. Off retains a revision. Unpairing denies access but re-pairing the same ID can recover the record. Reversing the patch leaves records inert.

Run `node --test --test-isolation=none *.test.mjs native-check.mjs owner-check.mjs native/owner-rpc.test.mjs` with Node 24 and the pinned distribution. Tests execute the two added TS module bodies with substituted imports. Real installed fs-safe JSON and sidecar locks operate on temporary files; Gateway admission, pairing, lock wrapper, mutation authority and transport are fixtures. Cases include anonymous and non-owner rejection, spoofing, revocation, handler recreation, concurrent writes, stale revisions and damaged state.

Under the same guard as the Solid test, run `node native/solid/rpc-source.mjs /path/to/patched-samples > "$PRIVATE_TMP/entry.tsx"` then `node native/solid/rpc-check.mjs "$PRIVATE_TMP/entry.tsx"` with a private scratch directory. Edge 159 passed actual patched controls with a mock controller/transport. No full application typecheck, real Gateway handshake or authenticated end-to-end restart yet. Review pairing lifecycle and policy before any deployment.
