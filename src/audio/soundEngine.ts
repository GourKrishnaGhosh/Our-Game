const MUTE_STORAGE_KEY = "the_war_room_sfx_muted_v1";

class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    this.muted = this.readStoredMute();
  }

  private readStoredMute(): boolean {
    try {
      if (typeof window === "undefined" || !window.localStorage) return false;
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
      }
    } catch {
      // Ignore storage failures
    }
  }

  toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    if (!next) {
      this.playClick();
    }
    return next;
  }

  private playTone(
    freq: number,
    durationSec: number,
    opts?: {
      type?: OscillatorType;
      gain?: number;
      delaySec?: number;
      endFreq?: number;
    }
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + (opts?.delaySec ?? 0);
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      const peak = opts?.gain ?? 0.06;

      osc.type = opts?.type ?? "sine";
      osc.frequency.setValueAtTime(freq, now);
      if (opts?.endFreq) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, opts.endFreq),
          now + durationSec
        );
      }

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(peak, now + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(amp);
      amp.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Non-fatal in restricted browser autoplay contexts
    }
  }

  playClick(): void {
    this.playTone(540, 0.055, { type: "triangle", gain: 0.035, endFreq: 420 });
  }

  playBuild(): void {
    this.playTone(180, 0.09, { type: "triangle", gain: 0.06, endFreq: 110 });
    this.playTone(392, 0.14, { type: "sine", gain: 0.05, delaySec: 0.04 });
    this.playTone(523.25, 0.18, { type: "sine", gain: 0.045, delaySec: 0.09 });
  }

  playUpgrade(): void {
    this.playTone(440, 0.12, { type: "triangle", gain: 0.045 });
    this.playTone(554.37, 0.12, { type: "triangle", gain: 0.045, delaySec: 0.06 });
    this.playTone(659.25, 0.2, { type: "sine", gain: 0.055, delaySec: 0.12 });
  }

  playHire(): void {
    this.playTone(493.88, 0.09, { type: "sine", gain: 0.045 });
    this.playTone(659.25, 0.13, { type: "sine", gain: 0.045, delaySec: 0.06 });
  }

  playVehicle(): void {
    this.playTone(260, 0.1, { type: "sawtooth", gain: 0.025, endFreq: 340 });
    this.playTone(520, 0.12, { type: "triangle", gain: 0.04, delaySec: 0.05 });
  }

  playCoin(): void {
    this.playTone(987.77, 0.08, { type: "sine", gain: 0.04 });
    this.playTone(1318.51, 0.16, { type: "sine", gain: 0.045, delaySec: 0.055 });
  }

  playDayAdvance(): void {
    this.playTone(392, 0.16, { type: "sine", gain: 0.045 });
    this.playTone(493.88, 0.16, { type: "sine", gain: 0.04, delaySec: 0.08 });
    this.playTone(587.33, 0.24, { type: "sine", gain: 0.05, delaySec: 0.16 });
  }

  playAlert(): void {
    this.playTone(310, 0.12, { type: "sawtooth", gain: 0.035, endFreq: 260 });
    this.playTone(255, 0.16, { type: "sawtooth", gain: 0.035, delaySec: 0.13 });
  }

  playCouncilCommit(): void {
    this.playTone(329.63, 0.22, { type: "triangle", gain: 0.045 });
    this.playTone(440, 0.24, { type: "sine", gain: 0.045, delaySec: 0.05 });
    this.playTone(659.25, 0.3, { type: "sine", gain: 0.05, delaySec: 0.1 });
  }
}

export const soundEngine = new ProceduralSoundEngine();
