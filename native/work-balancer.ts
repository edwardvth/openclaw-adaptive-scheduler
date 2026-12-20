type Draft = { mode: "off" | "personal" | "always-on"; minutes: string };

export function draftFor(drafts: ReadonlyMap<string, Draft>, id: string): Draft {
  return drafts.get(id) ?? { mode: "off", minutes: "15" };
}

export function previewPolicy(draft: Draft) {
  if (draft.mode === "off") return null;
  if (draft.mode === "always-on") return { mode: draft.mode };
  const idleMinutes = Number(draft.minutes);
  if (draft.mode !== "personal" || !/^\d+$/.test(draft.minutes) || idleMinutes < 1 || idleMinutes > 1440) {
    return undefined;
  }
  return { mode: draft.mode, idleMinutes };
}

export function changeDraft(
  drafts: ReadonlyMap<string, Draft>,
  id: string,
  change: { mode: string } | { minutes: string },
) {
  const next = new Map(drafts);
  const current = draftFor(drafts, id);
  if ("minutes" in change) next.set(id, { ...current, minutes: change.minutes });
  else if (change.mode === "personal" || change.mode === "always-on") {
    next.set(id, { ...current, mode: change.mode });
  } else next.delete(id);
  return next;
}
