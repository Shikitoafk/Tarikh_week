class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(value: boolean): void {
    this.enabled = value;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const startTime = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
      }

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    } catch {
      // Audio playback blocked or unavailable
    }
  }

  public playCardFlip(): void {
    this.playTone(320, 0.14, 'triangle', 0.1, 0, 560);
    this.playTone(640, 0.18, 'sine', 0.07, 0.06, 820);
  }

  public playTimerTick(urgent = false): void {
    if (urgent) {
      this.playTone(880, 0.09, 'triangle', 0.11, 0, 720);
    } else {
      this.playTone(540, 0.05, 'sine', 0.05);
    }
  }

  public playTimeUp(): void {
    this.playTone(440, 0.22, 'sawtooth', 0.08, 0, 320);
    this.playTone(293.66, 0.42, 'triangle', 0.13, 0.14, 220);
  }

  public playAnswerReveal(): void {
    // Refined TV studio chord shimmer
    this.playTone(523.25, 0.3, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.35, 'sine', 0.09, 0.06);
    this.playTone(783.99, 0.45, 'sine', 0.1, 0.12);
    this.playTone(1046.5, 0.5, 'sine', 0.07, 0.18);
  }

  public playScoreAward(): void {
    this.playTone(587.33, 0.16, 'triangle', 0.11, 0);
    this.playTone(880, 0.24, 'sine', 0.12, 0.09);
    this.playTone(1174.66, 0.36, 'sine', 0.09, 0.18);
  }

  public playBuzzer(): void {
    this.playTone(480, 0.14, 'triangle', 0.13, 0, 740);
    this.playTone(960, 0.22, 'sine', 0.09, 0.06);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.48, idx % 2 === 0 ? 'triangle' : 'sine', 0.1, idx * 0.09);
    });
  }
}

export const soundEngine = new SoundEngine();
