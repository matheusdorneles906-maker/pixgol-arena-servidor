class StadiumSoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType,
    gain = 0.08,
    delay = 0
  ) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), now + dur);
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.008);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private filteredNoise(
    dur: number,
    gain = 0.05,
    delay = 0,
    filterFreq = 900,
    filterQ = 0.9,
    filterType: BiquadFilterType = 'bandpass',
    attack = 0.01
  ) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = filterQ;
    const vol = ctx.createGain();
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + attack);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(vol);
    vol.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  /** Realistic leather ball thump + cleat snap */
  public kick(power = 0.5) {
    const p = Math.max(0.2, Math.min(1, power));
    this.tone(118 + p * 44, 38, 0.14, 'sine', 0.22 + p * 0.08);
    this.tone(210 + p * 75, 68, 0.055, 'triangle', 0.08);
    this.filteredNoise(0.065, 0.065 + p * 0.06, 0, 520 + p * 380, 1.1, 'bandpass', 0.004);
  }

  /** Crisp side-foot pass */
  public pass() {
    this.tone(152, 54, 0.085, 'sine', 0.14);
    this.filteredNoise(0.045, 0.045, 0, 740, 1.2, 'bandpass', 0.004);
  }

  /** Padded goalkeeper latex glove slap + body thud */
  public save() {
    this.tone(105, 42, 0.14, 'sine', 0.16);
    this.filteredNoise(0.11, 0.085, 0, 980, 1.0, 'bandpass', 0.005);
    this.filteredNoise(0.18, 0.045, 0.04, 1500, 0.7, 'bandpass', 0.02);
  }

  /** Heavy volley impact with stadium air rush */
  public superShot() {
    this.tone(142, 34, 0.28, 'sine', 0.28);
    this.tone(280, 74, 0.16, 'triangle', 0.14, 0.01);
    this.filteredNoise(0.28, 0.14, 0, 1100, 0.85, 'bandpass', 0.008);
    this.filteredNoise(0.45, 0.06, 0.06, 620, 0.55, 'lowpass', 0.04);
  }

  /** Grass & dirt turf slide scrape */
  public tackle() {
    this.tone(92, 42, 0.15, 'sine', 0.1);
    this.filteredNoise(0.22, 0.095, 0, 1250, 0.65, 'bandpass', 0.015);
    this.filteredNoise(0.18, 0.055, 0.04, 2400, 0.8, 'highpass', 0.02);
  }

  /** Authentic metallic aluminum goalpost clang */
  public postHit() {
    this.tone(618, 590, 0.34, 'sine', 0.11);
    this.tone(1245, 1190, 0.22, 'triangle', 0.055);
    this.filteredNoise(0.06, 0.06, 0, 2100, 2.0, 'bandpass', 0.002);
  }

  /** Authentic referee pea whistle trill */
  public whistle() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const playTrill = (start: number, dur: number, freq: number) => {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const vol = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(34, start);
      lfoGain.gain.setValueAtTime(95, start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      vol.gain.setValueAtTime(0.0001, start);
      vol.gain.linearRampToValueAtTime(0.055, start + 0.015);
      vol.gain.setValueAtTime(0.052, start + dur - 0.03);
      vol.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(vol);
      vol.connect(ctx.destination);
      osc.start(start);
      lfo.start(start);
      osc.stop(start + dur + 0.02);
      lfo.stop(start + dur + 0.02);
    };
    playTrill(now, 0.18, 2580);
    playTrill(now + 0.22, 0.28, 2460);
  }

  public countdown() {
    this.tone(740, 660, 0.085, 'sine', 0.05);
  }

  /** Layered realistic net swish + roaring stadium crowd eruption + brass sting */
  public goal() {
    // Crisp net ripple swish
    this.filteredNoise(0.24, 0.11, 0, 1900, 0.9, 'bandpass', 0.01);
    // Huge layered crowd roar swell
    this.filteredNoise(1.65, 0.13, 0.04, 520, 0.45, 'lowpass', 0.16);
    this.filteredNoise(1.45, 0.085, 0.12, 1180, 0.65, 'bandpass', 0.2);
    // Broadcast stadium horn chord
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((n, i) => this.tone(n, n * 1.006, 0.42, 'triangle', 0.042, i * 0.065));
  }

  public goldenGoal() {
    this.filteredNoise(1.2, 0.12, 0.05, 840, 0.55, 'bandpass', 0.14);
    this.tone(392.0, 523.25, 0.28, 'triangle', 0.075);
    this.tone(587.33, 783.99, 0.36, 'triangle', 0.075, 0.14);
  }

  public emote() {
    this.tone(560, 740, 0.065, 'sine', 0.055);
  }

  public mailbox() {
    this.tone(784, 792, 0.11, 'sine', 0.075);
    this.tone(1046.5, 1052, 0.2, 'sine', 0.075, 0.09);
  }

  public click() {
    this.tone(420, 280, 0.032, 'sine', 0.04);
  }

  public reward() {
    this.tone(523.25, 528, 0.1, 'sine', 0.065);
    this.tone(659.25, 665, 0.1, 'sine', 0.065, 0.075);
    this.tone(783.99, 792, 0.22, 'sine', 0.07, 0.15);
  }
}

export const sound = new StadiumSoundEngine();
