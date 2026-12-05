/**
 * setInterval for background polling that costs nothing while the tab is
 * hidden: ticks are skipped when the page isn't visible, and one refresh runs
 * as soon as the user comes back. Every poll is a serverless invocation, so
 * idle background tabs were a large share of the site's function CPU.
 * Returns a cleanup function for useEffect.
 */
export function visibleInterval(fn: () => void, ms: number): () => void {
  const runIfVisible = () => {
    if (document.visibilityState === "visible") fn();
  };
  const id = setInterval(runIfVisible, ms);
  document.addEventListener("visibilitychange", runIfVisible);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", runIfVisible);
  };
}
