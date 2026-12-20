const TRANSITIONS = new Map([
  ['queued', new Map([['reserve', 'reserved'], ['cancel', 'done']])],
  ['reserved', new Map([['start', 'running'], ['expire', 'queued'], ['cancel', 'done']])],
  ['running', new Map([['activity', 'paused'], ['lost', 'uncertain'], ['finish', 'done']])],
  ['paused', new Map([['idle', 'running'], ['lost', 'uncertain'], ['finish', 'done']])],
  ['uncertain', new Map([['found', 'paused'], ['stopped', 'done']])],
]);

export function transition(state, event) {
  const next = TRANSITIONS.get(state)?.get(event);
  if (next === undefined) {
    throw new Error(`Invalid transition: ${String(state)} + ${String(event)}`);
  }
  return next;
}
