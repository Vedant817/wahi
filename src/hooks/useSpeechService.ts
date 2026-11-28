import { useEffect, useState } from "react";
import { localSpeechStatus, type LocalSpeechStatus } from "../lib/local-speech";

export function useSpeechService() {
  const [status, setStatus] = useState<LocalSpeechStatus>({ status: "loading", available: false });
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const next = await localSpeechStatus();
      if (!active) return;
      setStatus(next);
      timer = setTimeout(() => void refresh(), next.available ? 15000 : 3000);
    };
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  return status;
}
