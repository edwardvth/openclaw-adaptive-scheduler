# Systems → device → Details

Development source patch for [OpenClaw 2026.12.10](https://github.com/openclaw/openclaw/tree/0f68edcaed4adacaf1ce2df4d887bf603949b664/ui/src/pages/systems). Not a plugin or an installation script. In a disposable development worktree at that commit, use patch -p1 --dry-run < /path/to/systems.patch before applying with patch -p1. Never edit the installed Gateway bundle.

The patch inserts a temporary policy editor after the device measurements. It starts Off. Select Personal to preview a 15-minute idle delay or Always-on to ignore activity. The output is a proposed policy, not a saved setting. Drafts live in the details component only. No telemetry collection, remote writes, or execution changes. The adjacent TypeScript file is the same helper embedded in the patch, provided for Node tests.

Checked against individual upstream files: patch application, syntax and policy tests. Not built, typechecked or browser-tested in a full OpenClaw checkout. Next: test keyboard navigation and device switches in a development build, bind profiles to authenticated owner-scoped configuration, and add a read-only placement observer. Activity enforcement requires a local worker signal, same-host acknowledgement and explicit support for pausing the workload. The UI refresh interval is not a pause mechanism.
