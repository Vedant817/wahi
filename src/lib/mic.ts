import type { VoiceProfile } from "../types";

export type MicFeatures = VoiceProfile;

export function compareProfiles(a: VoiceProfile, b: VoiceProfile): number {
  const dc = Math.abs(a.centroid - b.centroid) / 0.45;
  const dr = Math.abs(a.rms - b.rms) / 0.12;
  const dz = Math.abs(a.zcr - b.zcr) / 0.22;
  return (dc + dr + dz) / 3;
}

export function blendProfiles(a: VoiceProfile, b: VoiceProfile): VoiceProfile {
  const frames = a.frames + b.frames;
  const mix = (x: number, y: number) => (x * a.frames + y * b.frames) / Math.max(1, frames);
  return {
    centroid: mix(a.centroid, b.centroid),
    rms: mix(a.rms, b.rms),
    zcr: mix(a.zcr, b.zcr),
    frames,
  };
}

/**
 * One microphone stream per tab. It powers the level ring, barge-in detection
 * and the on-device voice profile. No audio is uploaded anywhere.
 */
export class MicMonitor {
  private stream: MediaStream | null = null;
  private generation = 0;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private time = new Float32Array(1024);
  private freq = new Float32Array(512);

  private noiseFloor = 0.01;
  private threshold = 0.018;
  private history: number[] = [];

  private level = 0;
  private onLevel: (level: number) => void = () => {};

  private bargeArmed = false;
  private bargeSince = 0;
  private bargeStart = 0;
  private onBarge: (() => void) | null = null;

  private silenceSince = 0;
  private silenceMs = 0;
  private onSilence: (() => void) | null = null;
  private silenceFired = false;

  private profileFrames: MicFeatures[] = [];
  private collectingProfile = false;

  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recorded: Blob | null = null;

  get ready(): boolean {
    return this.stream !== null;
  }

  async start(): Promise<boolean> {
    if (this.stream) {
      await this.resume();
      return true;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return false;
    const generation = ++this.generation;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); return false; }
      this.stream = stream;
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return true;
      this.ctx = new Ctx();
      await this.resume();
      if (generation !== this.generation || !this.stream || !this.ctx) return false;
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.6;
      this.source.connect(this.analyser);
      this.time = new Float32Array(this.analyser.fftSize);
      this.freq = new Float32Array(this.analyser.frequencyBinCount);
      this.history = [];
      this.timer = setInterval(() => this.tick(), 50);
      return true;
    } catch {
      if (generation === this.generation) this.stop();
      return false;
    }
  }

  private async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        // the next tap will try again
      }
    }
  }

  setLevelHandler(fn: (level: number) => void): void {
    this.onLevel = fn;
  }

  armBargeIn(fn: () => void): void {
    this.onBarge = fn;
    this.bargeArmed = true;
    this.bargeSince = 0;
    this.bargeStart = Date.now();
  }

  disarmBargeIn(): void {
    this.bargeArmed = false;
    this.onBarge = null;
    this.bargeSince = 0;
  }

  watchSilence(ms: number, fn: () => void): void {
    this.silenceMs = ms;
    this.silenceSince = Date.now();
    this.silenceFired = false;
    this.onSilence = fn;
  }

  clearSilence(): void {
    this.onSilence = null;
    this.silenceMs = 0;
    this.silenceFired = false;
  }

  startProfile(): void {
    this.profileFrames = [];
    this.collectingProfile = true;
  }

  stopProfile(): MicFeatures | null {
    this.collectingProfile = false;
    const frames = this.profileFrames;
    this.profileFrames = [];
    if (frames.length < 4) return null;
    return {
      centroid: frames.reduce((s, f) => s + f.centroid, 0) / frames.length,
      rms: frames.reduce((s, f) => s + f.rms, 0) / frames.length,
      zcr: frames.reduce((s, f) => s + f.zcr, 0) / frames.length,
      frames: frames.length,
    };
  }

  startRecording(): void {
    if (!this.stream || typeof MediaRecorder === "undefined") return;
    try {
      this.chunks = [];
      this.recorded = null;
      this.recorder = new MediaRecorder(this.stream);
      this.recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.chunks.push(event.data);
      };
      this.recorder.onstop = () => {
        this.recorded = new Blob(this.chunks, { type: this.recorder?.mimeType || "audio/webm" });
      };
      this.recorder.start(500);
    } catch {
      this.recorder = null;
    }
  }

  stopRecording(): Blob | null {
    try {
      if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    } catch {
      // ignore
    }
    this.recorder = null;
    return this.recorded;
  }

  stop(): void {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.disarmBargeIn();
    this.clearSilence();
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    this.stream = null;
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.analyser = null;
    this.source = null;
    this.level = 0;
    this.onLevel(0);
  }

  private tick(): void {
    if (!this.analyser) return;
    this.analyser.getFloatTimeDomainData(this.time);
    this.analyser.getFloatFrequencyData(this.freq);

    let sum = 0;
    let crossings = 0;
    let prev = this.time[0];
    for (let i = 0; i < this.time.length; i++) {
      const v = this.time[i];
      sum += v * v;
      if ((v >= 0 && prev < 0) || (v < 0 && prev >= 0)) crossings++;
      prev = v;
    }
    const rms = Math.sqrt(sum / this.time.length);
    const zcr = crossings / this.time.length;
    this.level = Math.min(1, rms * 7.5);
    this.onLevel(this.level);

    // A rolling 25th percentile is the room's floor. It follows a noisy lane
    // without ever being dragged up by the one person who is speaking.
    this.history.push(rms);
    if (this.history.length > 60) this.history.shift();
    const sorted = [...this.history].sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.25)] ?? 0.01;
    this.noiseFloor = Math.max(0.006, Math.min(0.05, floor));
    this.threshold = Math.max(0.016, this.noiseFloor * 1.8);

    const speaking = rms > this.threshold;

    if (this.collectingProfile && speaking) {
      let magSum = 0;
      let weighted = 0;
      const nyquist = (this.ctx?.sampleRate ?? 48000) / 2;
      for (let i = 0; i < this.freq.length; i++) {
        const mag = Math.pow(10, this.freq[i] / 20);
        magSum += mag;
        weighted += mag * (i / this.freq.length) * nyquist;
      }
      const centroid = magSum > 0 ? weighted / magSum / nyquist : 0;
      this.profileFrames.push({ centroid, rms, zcr, frames: 1 });
    }

    if (this.bargeArmed && this.onBarge) {
      const warm = Date.now() - this.bargeStart > 260;
      if (speaking && warm) {
        if (!this.bargeSince) this.bargeSince = Date.now();
        if (Date.now() - this.bargeSince >= 140) {
          const cb = this.onBarge;
          this.disarmBargeIn();
          cb();
        }
      } else {
        this.bargeSince = 0;
      }
    }

    if (this.onSilence && this.silenceMs > 0) {
      if (speaking) {
        this.silenceSince = Date.now();
      } else if (!this.silenceFired && Date.now() - this.silenceSince >= this.silenceMs) {
        this.silenceFired = true;
        const cb = this.onSilence;
        this.onSilence = null;
        cb();
      }
    }
  }
}
