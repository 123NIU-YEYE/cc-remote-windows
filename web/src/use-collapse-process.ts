import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "cc_remote_collapse_process";

function readCollapseProcess(): boolean {
  try { return window.localStorage.getItem(STORAGE_KEY) === "1"; }
  catch { return false; }
}

/** A browser-wide reading preference: process timelines and thinking start
 * collapsed for every engine, leaving one progress line per turn. */
export function useCollapseProcess() {
  const [collapseProcess, setValue] = useState(readCollapseProcess);

  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) setValue(readCollapseProcess());
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);

  const setCollapseProcess = useCallback((enabled: boolean) => {
    setValue(enabled);
    // Storage-blocked browsers still update in memory.
    try { window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0"); }
    catch { /* This setting remains usable for the current page. */ }
  }, []);

  return { collapseProcess, setCollapseProcess };
}
