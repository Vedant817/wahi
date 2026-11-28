import { useEffect, useState } from "react";
import { WahiEngine, type EngineRole } from "../lib/engine";
import type { EngineSnapshot } from "../types";

export function useWahi(role: EngineRole) {
  const [value, setValue] = useState<{ engine: WahiEngine; snapshot: EngineSnapshot } | null>(null);
  useEffect(() => {
    const engine = new WahiEngine(role);
    const update = () => setValue({ engine, snapshot: engine.getSnapshot() });
    const unsubscribe = engine.subscribe(update);
    update();
    return () => { unsubscribe(); engine.destroy(); };
  }, [role]);
  return value;
}
