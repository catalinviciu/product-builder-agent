/** Kept on globalThis because Next can load this module once per route. */
const state = ((globalThis as Record<symbol, unknown>)[Symbol.for("product-agent.sharing-locks")] ??= {
  chains: new Map<string, Promise<unknown>>(),
  running: new Map<string, Promise<unknown>>(),
}) as { chains: Map<string, Promise<unknown>>; running: Map<string, Promise<unknown>> };

/** One at a time per key. */
export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (state.chains.get(key) ?? Promise.resolve()).then(fn);
  state.chains.set(key, next.catch(() => undefined));
  return next;
}

/** A second call while one runs gets the same result instead of running again. */
export function shareInFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const current = state.running.get(key) as Promise<T> | undefined;
  if (current) return current;
  const next = fn().finally(() => state.running.delete(key));
  state.running.set(key, next);
  return next;
}
