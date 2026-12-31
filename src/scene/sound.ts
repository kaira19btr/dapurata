/**
 * Procedural Web Audio sound effects synced to Dapurata's 5-step 3D story animations.
 * Zero external audio files — synthesized on the fly inside the browser.
 */

export class StorySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timers: number[] = [];
  private activeNodes: Set<AudioNode> = new Set();
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.02);
    }
    if (muted) {
      this.cancelAll();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createPan(ctx: AudioContext, pan: number): AudioNode {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      p.connect(this.masterGain!);
      return p;
    }
    return this.masterGain!;
  }

  private schedule(delaySec: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timers = this.timers.filter((t) => t !== id);
      if (!this.muted) fn();
    }, Math.max(0, Math.round(delaySec * 1000)));
    this.timers.push(id);
  }

  private trackSource(node: AudioScheduledSourceNode): void {
    this.activeNodes.add(node);
    node.onended = () => {
      this.activeNodes.delete(node);
    };
  }

  public cancelAll(): void {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];

    for (const node of this.activeNodes) {
      try {
        (node as AudioScheduledSourceNode).stop();
      } catch {
        // already stopped
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeNodes.clear();
  }

  public dispose(): void {
    this.cancelAll();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }

  /** Soft filtered noise sweep (whoosh, steam, seal peel, slide). */
  private playNoise(opts: {
    duration: number;
    freqStart: number;
    freqEnd: number;
    q?: number;
    gain: number;
    type?: BiquadFilterType;
    attack?: number;
    pan?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.Q.value = opts.q ?? 1.8;
    filter.frequency.setValueAtTime(opts.freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.freqEnd),
      now + opts.duration,
    );

    const amp = ctx.createGain();
    const atk = Math.min(opts.attack ?? 0.015, opts.duration * 0.45);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(opts.gain, now + atk);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    const out = this.createPan(ctx, opts.pan ?? 0);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(out);

    this.trackSource(src);
    src.start(now);
    src.stop(now + opts.duration + 0.04);
  }

  /** Warm pitched tone (cardboard thud, chime, thermometer beep, warning alert). */
  private playTone(opts: {
    freqStart: number;
    freqEnd?: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
    attack?: number;
    lowpass?: number;
    pan?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freqStart, now);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, opts.freqEnd),
        now + opts.duration,
      );
    }

    const amp = ctx.createGain();
    const atk = Math.min(opts.attack ?? 0.008, opts.duration * 0.4);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(opts.gain, now + atk);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    const out = this.createPan(ctx, opts.pan ?? 0);
    if (opts.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.lowpass;
      osc.connect(lp);
      lp.connect(amp);
    } else {
      osc.connect(amp);
    }
    amp.connect(out);

    this.trackSource(osc);
    osc.start(now);
    osc.stop(now + opts.duration + 0.04);
  }

  /** Tactile cardboard meal-box tap/thump. */
  private playBoxTap(pitch = 1, gain = 0.24, pan = 0): void {
    this.playTone({
      freqStart: 190 * pitch,
      freqEnd: 92 * pitch,
      duration: 0.11,
      gain,
      type: 'sine',
      attack: 0.004,
      pan,
    });
    this.playNoise({
      duration: 0.045,
      freqStart: 1100 * pitch,
      freqEnd: 460 * pitch,
      q: 2.2,
      gain: gain * 0.32,
      attack: 0.003,
      pan,
    });
  }

  /**
   * Play synchronized procedural audio cue sequence for a story step transition.
   * Cancels any in-flight sounds from the previous step immediately.
   */
  public playStepTransition(fromStep: number, toStep: number, reducedMotion = false): void {
    this.cancelAll();
    if (this.muted) return;

    // Wake AudioContext synchronously inside user gesture handler
    if (!this.ensureContext()) return;

    if (reducedMotion) {
      // Single subtle confirmation tap when animations jump instantly
      this.playBoxTap(1.05, 0.18, 0);
      return;
    }

    switch (toStep) {
      case 0: {
        // Reset back to one closed meal box
        if (fromStep >= 2) {
          this.playNoise({
            duration: 0.55,
            freqStart: 1100,
            freqEnd: 320,
            q: 1.4,
            gain: 0.12,
            attack: 0.08,
          });
        }
        if (fromStep === 1) {
          // Soft lid close click
          this.playBoxTap(0.95, 0.2, 0);
        } else {
          this.schedule(0.28, () => this.playBoxTap(0.88, 0.24, 0));
        }
        break;
      }

      case 1: {
        // Turn box front, break green seal, swing lid open, steam rises
        if (fromStep >= 2) {
          this.playNoise({
            duration: 0.38,
            freqStart: 880,
            freqEnd: 360,
            q: 1.5,
            gain: 0.1,
            attack: 0.05,
          });
        }
        // Seal snap
        this.schedule(0.08, () => {
          this.playNoise({
            duration: 0.065,
            freqStart: 2200,
            freqEnd: 950,
            type: 'highpass',
            q: 1.4,
            gain: 0.13,
            attack: 0.004,
          });
        });
        // Warm rising hinge swing whoosh
        this.schedule(0.14, () => {
          this.playNoise({
            duration: 0.42,
            freqStart: 280,
            freqEnd: 780,
            q: 2.0,
            gain: 0.16,
            attack: 0.07,
          });
          this.playTone({
            freqStart: 220,
            freqEnd: 350,
            duration: 0.28,
            gain: 0.08,
            type: 'triangle',
            attack: 0.04,
            lowpass: 900,
          });
        });
        // Soft rising steam hiss once food is exposed
        this.schedule(0.45, () => {
          this.playNoise({
            duration: 0.85,
            freqStart: 1900,
            freqEnd: 3100,
            q: 1.2,
            gain: 0.055,
            attack: 0.22,
          });
        });
        break;
      }

      case 2: {
        // Lid closes -> zoom out -> 18 boxes fly into Ani (left), Budi (right), Citra (center)
        if (fromStep === 1) {
          this.playBoxTap(0.92, 0.22, 0);
        }
        // Burst whoosh as 18 boxes spread out
        this.schedule(0.20, () => {
          this.playNoise({
            duration: 0.58,
            freqStart: 360,
            freqEnd: 1350,
            q: 1.2,
            gain: 0.14,
            attack: 0.08,
          });
        });
        // Subtle staggered settling taps panned across Ani (-0.55), Budi (+0.55), Citra (0)
        const taps: Array<[number, number, number]> = [
          [0.74, 0.96, -0.58],
          [0.84, 1.04, 0.58],
          [0.94, 1.12, -0.45],
          [1.03, 0.98, 0.0],
          [1.13, 1.18, 0.45],
          [1.24, 1.08, -0.1],
        ];
        for (const [delay, pitch, pan] of taps) {
          this.schedule(delay, () => this.playBoxTap(pitch, 0.14, pan));
        }
        break;
      }

      case 3: {
        // Zoom in to Citra box -> lid opens -> thermometer enters -> 62°C beep -> lid closes -> pullback + red alert
        // 0.00s zoom-in whoosh
        this.playNoise({
          duration: 0.55,
          freqStart: 320,
          freqEnd: 780,
          q: 1.6,
          gain: 0.11,
          attack: 0.1,
        });
        // 0.28s small Citra lid opens
        this.schedule(0.28, () => {
          this.playNoise({
            duration: 0.24,
            freqStart: 520,
            freqEnd: 1080,
            q: 2.0,
            gain: 0.12,
            attack: 0.04,
          });
        });
        // 0.68s stainless thermometer probe slides down into drumstick
        this.schedule(0.68, () => {
          this.playNoise({
            duration: 0.26,
            freqStart: 1800,
            freqEnd: 920,
            q: 3.0,
            gain: 0.08,
            attack: 0.03,
          });
        });
        // 1.24s digital thermometer double-beep (62°C, below 70°C!)
        this.schedule(1.24, () => {
          this.playTone({
            freqStart: 920,
            duration: 0.11,
            gain: 0.16,
            type: 'triangle',
            attack: 0.006,
            lowpass: 2400,
          });
        });
        this.schedule(1.42, () => {
          this.playTone({
            freqStart: 760,
            duration: 0.16,
            gain: 0.16,
            type: 'triangle',
            attack: 0.006,
            lowpass: 2200,
          });
        });
        // 2.52s lid closes + pullback whoosh
        this.schedule(2.52, () => {
          this.playBoxTap(0.95, 0.18, 0);
        });
        this.schedule(2.78, () => {
          this.playNoise({
            duration: 0.65,
            freqStart: 760,
            freqEnd: 260,
            q: 1.5,
            gain: 0.11,
            attack: 0.09,
          });
        });
        // 2.98s muted red hold tone as all 5 Citra lids turn #B3261E
        this.schedule(2.98, () => {
          this.playTone({
            freqStart: 277,
            freqEnd: 247,
            duration: 0.22,
            gain: 0.16,
            type: 'triangle',
            attack: 0.015,
            lowpass: 680,
          });
        });
        this.schedule(3.22, () => {
          this.playTone({
            freqStart: 207,
            freqEnd: 185,
            duration: 0.34,
            gain: 0.18,
            type: 'triangle',
            attack: 0.015,
            lowpass: 620,
          });
        });
        break;
      }

      case 4: {
        // Citra shrinks back, 3 green boxes land at Ani (left), 2 yellow at Budi (right) + warm completion chime
        this.playNoise({
          duration: 0.48,
          freqStart: 620,
          freqEnd: 260,
          q: 1.6,
          gain: 0.1,
          attack: 0.08,
        });

        // Landing moments synced to delay + ~0.65s drop duration
        const landings: Array<[number, number, number, number]> = [
          [0.80, 1.0, 523.25, -0.52], // Ani #1 (C5)
          [0.92, 1.08, 659.25, 0.52], // Budi #1 (E5)
          [0.95, 1.05, 587.33, -0.45], // Ani #2 (D5)
          [1.06, 1.14, 783.99, 0.45], // Budi #2 (G5)
          [1.10, 1.12, 659.25, -0.40], // Ani #3 (E5)
        ];
        for (const [delay, tapPitch, noteFreq, pan] of landings) {
          this.schedule(delay, () => {
            this.playBoxTap(tapPitch, 0.2, pan);
            this.playTone({
              freqStart: noteFreq,
              duration: 0.18,
              gain: 0.08,
              type: 'sine',
              attack: 0.008,
              pan,
            });
          });
        }

        // Gentle warm resolved major chord once all 180 portions are fulfilled
        this.schedule(1.36, () => {
          this.playTone({ freqStart: 523.25, duration: 0.55, gain: 0.075, type: 'sine', attack: 0.02, pan: -0.2 });
          this.playTone({ freqStart: 659.25, duration: 0.62, gain: 0.07, type: 'sine', attack: 0.025, pan: 0.0 });
          this.playTone({ freqStart: 783.99, duration: 0.72, gain: 0.07, type: 'sine', attack: 0.03, pan: 0.2 });
        });
        break;
      }

      default:
        break;
    }
  }
}
