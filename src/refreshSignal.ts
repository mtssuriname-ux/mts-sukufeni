export function refreshSignal(screen: AbortSignal, refresh: AbortSignal) {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([screen, refresh]);
  const controller = new AbortController();
  for (const signal of [screen, refresh]) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true, signal: controller.signal });
  }
  return controller.signal;
}
