import { afterEach, expect, it, vi } from "vitest";
import { MicMonitor } from "./mic";

afterEach(() => vi.unstubAllGlobals());

it("releases a microphone granted after the conversation was cancelled", async () => {
  let grant!: (value: MediaStream) => void;
  const stop = vi.fn();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => new Promise<MediaStream>(resolve => { grant = resolve; }) } });
  const monitor = new MicMonitor();
  const starting = monitor.start();
  monitor.stop();
  grant({ getTracks: () => [{ stop }] } as unknown as MediaStream);
  expect(await starting).toBe(false);
  expect(stop).toHaveBeenCalledOnce();
  expect(monitor.ready).toBe(false);
});
