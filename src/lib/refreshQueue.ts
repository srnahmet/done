/** Coalesce events arriving during a fetch into a follow-up fetch instead of dropping them. */
export function createRefreshQueue(run: () => Promise<void>) {
  let running = false;
  let pending = false;
  let disposed = false;
  const refresh = async () => {
    if (disposed) return;
    pending = true;
    if (running) return;
    running = true;
    try {
      do {
        pending = false;
        await run();
      } while (pending && !disposed);
    } finally { running = false; }
  };
  return { refresh, dispose: () => { disposed = true; pending = false; } };
}
