import type { FlightPhase } from "../types/acars";

/**
 * Lightweight, zero-dependency Cabin PA chime & phase cue engine using Web Audio API.
 * Plays subtle cockpit/cabin chimes on key flight phases (boarding, takeoff, cruise, approach, landing).
 */
export class CabinAudioEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public volume = 0.25;

  public onPhaseChange(phase: FlightPhase): void {
    if (!this.enabled || typeof window === "undefined") return;

    switch (phase) {
      case "boarding":
      case "takeoff":
        this.playChime([523.25, 659.25]); // C5 -> E5 (cabin ready)
        break;
      case "cruise":
        this.playChime([659.25, 783.99]); // E5 -> G5 (seatbelt off cue)
        break;
      case "approach":
        this.playChime([783.99, 659.25, 523.25]); // G5 -> E5 -> C5 (prepare cabin for landing)
        break;
      case "shutdown":
        this.playChime([523.25, 659.25, 783.99]); // Arrival chime
        break;
      default:
        break;
    }
  }

  private playChime(freqs: number[]): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      const now = this.ctx.currentTime;
      freqs.forEach((freq, i) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.16);
        gain.gain.setValueAtTime(0.0001, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.01, this.volume * 0.3), now + i * 0.16 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.32);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.35);
      });
    } catch {
      // ignore audio autoplay restrictions
    }
  }
}
