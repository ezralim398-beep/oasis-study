// Zero-dependency Web Audio API synthesizer for ambient study soundscapes & UI chimes

export type SoundChannel = 'waves' | 'fire' | 'rain';

class OasisAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private gains: Record<SoundChannel, GainNode | null> = {
    waves: null,
    fire: null,
    rain: null,
  };
  private volumes: Record<SoundChannel, number> = {
    waves: 0,
    fire: 0,
    rain: 0,
  };
  private crackleTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: 'pink' | 'brown' | 'white', seconds = 4): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.2;
      }
      return buffer;
    }

    // Pink noise (Voss-McCartney approximation)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private initAmbientGraph(ctx: AudioContext) {
    if (this.initialized) return;
    this.initialized = true;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.7;
    this.masterGain.connect(ctx.destination);

    // 1. Galilee Waves — brown noise modulated by slow sine LFO
    const waveSource = ctx.createBufferSource();
    waveSource.buffer = this.createNoiseBuffer(ctx, 'brown', 6);
    waveSource.loop = true;

    const waveFilter = ctx.createBiquadFilter();
    waveFilter.type = 'lowpass';
    waveFilter.frequency.value = 420;

    const waveSwell = ctx.createGain();
    waveSwell.gain.value = 0.55;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.12; // ~8s gentle lake wave cycle
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.32;
    lfo.connect(lfoDepth);
    lfoDepth.connect(waveSwell.gain);

    const waveGain = ctx.createGain();
    waveGain.gain.value = 0;

    waveSource.connect(waveFilter);
    waveFilter.connect(waveSwell);
    waveSwell.connect(waveGain);
    waveGain.connect(this.masterGain);
    waveSource.start();
    lfo.start();
    this.gains.waves = waveGain;

    // 2. Desert Night Campfire — warm rumble + subtle wood crackles
    const fireSource = ctx.createBufferSource();
    fireSource.buffer = this.createNoiseBuffer(ctx, 'brown', 5);
    fireSource.loop = true;

    const fireFilter = ctx.createBiquadFilter();
    fireFilter.type = 'bandpass';
    fireFilter.frequency.value = 180;
    fireFilter.Q.value = 0.7;

    const fireGain = ctx.createGain();
    fireGain.gain.value = 0;

    fireSource.connect(fireFilter);
    fireFilter.connect(fireGain);
    fireGain.connect(this.masterGain);
    fireSource.start();
    this.gains.fire = fireGain;

    this.crackleTimer = setInterval(() => {
      if (!this.ctx || !this.gains.fire || this.volumes.fire <= 0.02) return;
      if (Math.random() > 0.45) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const f = this.ctx.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(700 + Math.random() * 1900, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.025);
      f.type = 'highpass';
      f.frequency.value = 600;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.09 * this.volumes.fire, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      osc.connect(f);
      f.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.035);
    }, 220);

    // 3. Ancient Library Rain — crisp filtered pink noise
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = this.createNoiseBuffer(ctx, 'pink', 5);
    rainSource.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1200;
    rainFilter.Q.value = 0.5;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.masterGain);
    rainSource.start();
    this.gains.rain = rainGain;
  }

  public setVolume(channel: SoundChannel, value01: number) {
    const clamped = Math.max(0, Math.min(1, value01));
    this.volumes[channel] = clamped;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.initAmbientGraph(ctx);
    const node = this.gains[channel];
    if (node) {
      node.gain.setTargetAtTime(clamped * 0.55, ctx.currentTime, 0.08);
    }
  }

  public stopAllAmbient() {
    (['waves', 'fire', 'rain'] as SoundChannel[]).forEach((ch) => {
      this.volumes[ch] = 0;
      if (this.ctx && this.gains[ch]) {
        this.gains[ch]!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
    });
  }

  // Soft WhatsApp-like incoming message pop
  public playMessagePop() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  // Gentle wind-chime for "点灯提醒" nudge
  public playNudgeChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880, 1174.66]; // D5, A5, D6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.8);
    });
  }

  // Warm sanctuary bell for completing a focus session
  public playFocusCompleteBell() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const harmonics = [
      { f: 440, g: 0.12, d: 1.8 },
      { f: 659.25, g: 0.07, d: 1.5 },
      { f: 880, g: 0.05, d: 1.2 },
    ];
    harmonics.forEach((h) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(h.f, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(h.g, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + h.d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + h.d + 0.05);
    });
  }

  public dispose() {
    if (this.crackleTimer) {
      clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
  }
}

export const audioEngine = new OasisAudioEngine();
