export class AudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastBeep = 0;
  private lastScrape = 0;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const bufLen = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

      // Engine harmonic pair
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 27.5;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 240;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      this.engineSubOsc.start();

      // Tire squeal
      const skidSrc = this.ctx.createBufferSource();
      skidSrc.buffer = this.noiseBuf;
      skidSrc.loop = true;
      const skidFilter = this.ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1420;
      skidFilter.Q.value = 5.5;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      skidSrc.start();

      // Wind rush at highway speed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.8;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.ctx.destination);
      windSrc.start();

      // Siren
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 720;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.ctx.destination);
      this.sirenOsc.start();
    } catch {
      this.ctx = null;
    }
  }

  silence() {
    if (!this.ctx || !this.engineGain || !this.skidGain || !this.windGain || !this.sirenGain) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.04);
    this.skidGain.gain.setTargetAtTime(0, t, 0.04);
    this.windGain.gain.setTargetAtTime(0, t, 0.04);
    this.sirenGain.gain.setTargetAtTime(0, t, 0.04);
  }

  updateContinuous(
    rpmRatio: number,
    throttle: number,
    speedMs: number,
    skidAmount: number,
    sirenMode: 'none' | 'ambulance' | 'police',
    timeSec: number,
    active: boolean,
  ) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.muted || !active) {
      this.silence();
      return;
    }
    const t = this.ctx.currentTime;
    const freq = 42 + rpmRatio * 145;
    this.engineOsc!.frequency.setTargetAtTime(freq, t, 0.045);
    this.engineSubOsc!.frequency.setTargetAtTime(freq * 0.5, t, 0.045);
    this.engineFilter!.frequency.setTargetAtTime(175 + rpmRatio * 560 + throttle * 310, t, 0.055);
    this.engineGain!.gain.setTargetAtTime(0.015 + throttle * 0.022 + rpmRatio * 0.016, t, 0.06);

    const skidVol = Math.min(0.06, skidAmount * 0.06);
    this.skidGain!.gain.setTargetAtTime(skidVol, t, 0.04);

    const windVol = Math.min(0.032, Math.max(0, (speedMs - 14) / 70) * 0.032);
    this.windGain!.gain.setTargetAtTime(windVol, t, 0.08);

    if (sirenMode === 'ambulance') {
      const hi = Math.floor(timeSec * 2.2) % 2 === 0;
      this.sirenOsc!.frequency.setTargetAtTime(hi ? 960 : 770, t, 0.02);
      this.sirenGain!.gain.setTargetAtTime(0.028, t, 0.05);
    } else if (sirenMode === 'police') {
      const wave = Math.sin(timeSec * 4.5);
      this.sirenOsc!.frequency.setTargetAtTime(760 + wave * 240, t, 0.03);
      this.sirenGain!.gain.setTargetAtTime(0.025, t, 0.05);
    } else {
      this.sirenGain!.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  /** Multi-layer impact audio: low chassis thump + crunch burst + optional glass shatter */
  playCrash(intensity: number, includeGlass = false) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    try {
      const now = this.ctx.currentTime;
      const clamped = Math.max(0.08, Math.min(1.0, intensity));
      const vol = 0.05 + clamped * 0.28;

      // Crumple crunch noise
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600 + clamped * 1400, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.36);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.46);

      // Sub chassis thump
      const thump = this.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(118 + Math.random() * 18, now);
      thump.frequency.exponentialRampToValueAtTime(28, now + 0.26);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(vol * 1.15, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      thump.connect(tg);
      tg.connect(this.ctx.destination);
      thump.start(now);
      thump.stop(now + 0.32);

      // Glass tinkle bursts on severe impacts
      if (includeGlass && clamped > 0.35) {
        const gSrc = this.ctx.createBufferSource();
        gSrc.buffer = this.noiseBuf;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(3400, now);
        const gg = this.ctx.createGain();
        gg.gain.setValueAtTime(clamped * 0.09, now + 0.02);
        gg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        gSrc.connect(hp);
        hp.connect(gg);
        gg.connect(this.ctx.destination);
        gSrc.start(now + 0.02);
        gSrc.stop(now + 0.32);
      }
    } catch {
      // ignore audio glitches
    }
  }

  playScrape(intensity: number) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    const nowMs = performance.now();
    if (nowMs - this.lastScrape < 90) return;
    this.lastScrape = nowMs;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + Math.random() * 800, now);
      bp.Q.value = 3.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(Math.min(0.08, intensity * 0.06), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.11);
    } catch {
      // ignore
    }
  }

  playEtcChime() {
    if (!this.ctx || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [880, 1318.5].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(0.0001, now + i * 0.11);
        g.gain.linearRampToValueAtTime(0.085, now + i * 0.11 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.24);
        osc.connect(g);
        g.connect(this.ctx!.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.25);
      });
    } catch {
      // ignore
    }
  }

  playAebBeep() {
    if (!this.ctx || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBeep < 140) return;
    this.lastBeep = nowMs;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 1180;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.028, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
    } catch {
      // ignore
    }
  }

  playAirbagPop() {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.2);
    } catch {
      // ignore
    }
  }
}
