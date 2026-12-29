import { SpeciesId, WeatherCondition } from '../types/game';

class WildernessAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private initialized = false;
  private masterVol = 0.7;
  private ambientVol = 0.55;
  private nextBirdTime = 0;

  public init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVol;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = this.ambientVol;
      this.ambientGain.connect(this.masterGain);

      // Continuous wind & rain noise beds
      const bufferSize = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.97 * b0 + white * 0.03;
        data[i] = b0 * 3.2;
      }

      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 1.4;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.08;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.ambientGain);
      windSrc.start();

      // Rain white-noise bed
      const rainBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const rData = rainBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        rData[i] = Math.random() * 2 - 1;
      }
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;
      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'highpass';
      this.rainFilter.frequency.value = 1800;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ambientGain);
      rainSrc.start();

      this.initialized = true;
    } catch {
      // Ignore audio errors if blocked
    }
  }

  public setVolumes(master: number, ambient: number) {
    this.masterVol = master;
    this.ambientVol = ambient;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(master, this.ctx.currentTime, 0.05);
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(ambient, this.ctx.currentTime, 0.05);
    }
  }

  public updateAmbience(windSpeedMs: number, weather: WeatherCondition, isNight: boolean, insideLodge: boolean) {
    if (!this.ctx || !this.windGain || !this.windFilter || !this.rainGain) return;
    const now = this.ctx.currentTime;
    const lodgeDamp = insideLodge ? 0.3 : 1.0;

    const targetWindGain = Math.min(0.32, 0.03 + windSpeedMs * 0.018) * lodgeDamp;
    this.windGain.gain.setTargetAtTime(targetWindGain, now, 0.4);
    this.windFilter.frequency.setTargetAtTime(260 + windSpeedMs * 35, now, 0.4);

    const targetRain =
      weather === 'rain' ? 0.09 * lodgeDamp : weather === 'storm' ? 0.17 * lodgeDamp : 0;
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.5);

    if (now > this.nextBirdTime && !insideLodge && weather !== 'storm') {
      this.nextBirdTime = now + (isNight ? 5 + Math.random() * 8 : 2.5 + Math.random() * 6);
      if (isNight) {
        this.playCricketChirp();
      } else {
        this.playBirdsong();
      }
    }
  }

  private playBirdsong() {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const baseFreq = 2100 + Math.random() * 1400;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(baseFreq + i * 180, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.28, t + 0.07);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.035, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.09);
      osc.connect(gain);
      gain.connect(this.ambientGain);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  private playCricketChirp() {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(4200, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.015, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
      osc.connect(gain);
      gain.connect(this.ambientGain);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  public playThunder() {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const dur = 2.6;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const env = Math.exp(-i / (this.ctx.sampleRate * 0.85));
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    const g = this.ctx.createGain();
    g.gain.value = 0.5;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambientGain);
    src.start(now);
  }

  public playFootstep(surface: 'grass' | 'wood' | 'water' | 'rock', sprinting: boolean) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const vol = sprinting ? 0.14 : 0.08;

    if (surface === 'wood') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115 + Math.random() * 20, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      g.gain.setValueAtTime(vol * 1.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    const dur = surface === 'water' ? 0.18 : 0.09;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = surface === 'water' ? 950 : surface === 'rock' ? 700 : 480;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playGunshot(type: 'rifle' | 'shotgun') {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Punchy low-end transient
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(type === 'rifle' ? 210 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    oscGain.gain.setValueAtTime(0.55, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    // High-energy supersonic crack + valley reverb tail
    const dur = 1.15;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / this.ctx.sampleRate;
      const crack = t < 0.09 ? Math.exp(-t * 32) : 0;
      const echo = Math.exp(-t * 2.8) * 0.24;
      d[i] = (Math.random() * 2 - 1) * (crack + echo);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(type === 'rifle' ? 4800 : 3200, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.95);
    const g = this.ctx.createGain();
    g.gain.value = 0.85;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playBoltCycle() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Authentic 4-stage steel bolt action: (1) handle lift/unlock, (2) slide back + brass flick, (3) slide forward, (4) lock down
    const stages = [
      { t: 0.18, dur: 0.032, fStart: 1350, fEnd: 620, noiseFreq: 2600, q: 3.5, vol: 0.085 },
      { t: 0.30, dur: 0.085, fStart: 920, fEnd: 1180, noiseFreq: 3400, q: 2.2, vol: 0.07 },
      { t: 0.49, dur: 0.075, fStart: 1080, fEnd: 780, noiseFreq: 2900, q: 2.4, vol: 0.075 },
      { t: 0.63, dur: 0.038, fStart: 1520, fEnd: 460, noiseFreq: 2100, q: 4.2, vol: 0.105 },
    ];

    stages.forEach((st) => {
      if (!this.ctx || !this.masterGain) return;
      // Filtered steel friction burst
      const len = Math.max(64, Math.floor(this.ctx.sampleRate * st.dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.sin((i / len) * Math.PI);
        d[i] = (Math.random() * 2 - 1) * env;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(st.noiseFreq, now + st.t);
      bp.Q.value = st.q;
      const g = this.ctx.createGain();
      g.gain.value = st.vol;
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now + st.t);

      // Crisp metallic detent clack
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(st.fStart, now + st.t);
      osc.frequency.exponentialRampToValueAtTime(st.fEnd, now + st.t + 0.025);
      og.gain.setValueAtTime(st.vol * 0.85, now + st.t);
      og.gain.exponentialRampToValueAtTime(0.001, now + st.t + 0.028);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(now + st.t);
      osc.stop(now + st.t + 0.032);
    });
  }

  public playReload(isShotgun: boolean) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const triggerClick = (offset: number, f1: number, f2: number, bpFreq: number, dur: number, vol: number) => {
      if (!this.ctx || !this.masterGain) return;
      const len = Math.max(64, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.4));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = bpFreq;
      bp.Q.value = 2.6;
      const ng = this.ctx.createGain();
      ng.gain.value = vol;
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now + offset);

      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f1, now + offset);
      osc.frequency.exponentialRampToValueAtTime(f2, now + offset + Math.min(0.05, dur));
      og.gain.setValueAtTime(vol * 0.9, now + offset);
      og.gain.exponentialRampToValueAtTime(0.001, now + offset + Math.min(0.055, dur));
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.06);
    };

    if (isShotgun) {
      // Top-lever latch snap, hinge clunk, 2 hull drops, twin shell thumb-insert, decisive breech lock
      triggerClick(0.06, 980, 420, 2200, 0.05, 0.11);
      triggerClick(0.24, 520, 210, 1400, 0.08, 0.09);
      triggerClick(0.76, 860, 520, 1900, 0.06, 0.085);
      triggerClick(0.95, 920, 560, 2000, 0.06, 0.085);
      triggerClick(1.28, 740, 260, 1550, 0.075, 0.14);
    } else {
      // Bolt unlock/pull -> mag latch click -> mag drop -> fresh mag seat clack -> bolt push/lock
      triggerClick(0.12, 1280, 620, 2700, 0.06, 0.08);
      triggerClick(0.36, 780, 340, 1700, 0.055, 0.095);
      triggerClick(0.96, 680, 380, 1850, 0.075, 0.11);
      triggerClick(1.12, 1100, 540, 2300, 0.045, 0.11);
      triggerClick(1.38, 1020, 740, 2900, 0.07, 0.085);
      triggerClick(1.54, 1460, 480, 2100, 0.045, 0.12);
    }
  }

  public playShotgunReload() {
    this.playReload(true);
  }

  public playCaller(callerId: string) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    if (callerId === 'caller_roe_deer') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.25);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (callerId === 'caller_red_deer') {
      osc.type = 'sawtooth';
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 520;
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.linearRampToValueAtTime(195, now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(98, now + 1.15);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.2, now + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      osc.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.25);
    } else if (callerId === 'caller_fox') {
      osc.type = 'sawtooth';
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2100;
      osc.frequency.setValueAtTime(2200, now);
      osc.frequency.exponentialRampToValueAtTime(1450, now + 0.45);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.13, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.5);
    } else if (callerId === 'caller_duck') {
      [0, 0.22, 0.44].forEach((off) => {
        if (!this.ctx || !this.masterGain) return;
        const o = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const gn = this.ctx.createGain();
        o.type = 'sawtooth';
        f.type = 'bandpass';
        f.frequency.value = 1100;
        o.frequency.setValueAtTime(520, now + off);
        o.frequency.exponentialRampToValueAtTime(340, now + off + 0.14);
        gn.gain.setValueAtTime(0.14, now + off);
        gn.gain.exponentialRampToValueAtTime(0.001, now + off + 0.16);
        o.connect(f);
        f.connect(gn);
        gn.connect(this.masterGain);
        o.start(now + off);
        o.stop(now + off + 0.17);
      });
    } else {
      // Goose / boar / big game horn
      osc.type = 'sawtooth';
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      const isGoose = callerId === 'caller_goose';
      const isBigGame = callerId === 'caller_big_game';
      f.frequency.value = isGoose ? 780 : isBigGame ? 360 : 280;
      osc.frequency.setValueAtTime(isGoose ? 420 : isBigGame ? 165 : 120, now);
      osc.frequency.exponentialRampToValueAtTime(isGoose ? 580 : isBigGame ? 115 : 88, now + (isBigGame ? 0.55 : 0.35));
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isBigGame ? 0.6 : 0.42));
      osc.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + (isBigGame ? 0.65 : 0.45));
    }
  }

  public playDistantAnimalCall(speciesId: SpeciesId, distanceM: number) {
    if (!this.ctx || !this.ambientGain) return;
    const attenuation = Math.max(0.08, 1 - distanceM / 220);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    f.type = 'lowpass';
    f.frequency.value = 700;

    if (speciesId === 'grey_wolf') {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.linearRampToValueAtTime(420, now + 0.4);
      osc.frequency.exponentialRampToValueAtTime(220, now + 1.4);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.08 * attenuation, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      osc.connect(f);
      f.connect(g);
      g.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 1.5);
    } else if (speciesId === 'bison' || speciesId === 'brown_bear') {
      osc.frequency.setValueAtTime(95, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.65);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.09 * attenuation, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      osc.connect(f);
      f.connect(g);
      g.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 0.75);
    } else if (speciesId === 'golden_eagle' || speciesId === 'mountain_lion') {
      osc.type = speciesId === 'golden_eagle' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(speciesId === 'golden_eagle' ? 1650 : 620, now);
      osc.frequency.exponentialRampToValueAtTime(speciesId === 'golden_eagle' ? 980 : 340, now + 0.42);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.06 * attenuation, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(f);
      f.connect(g);
      g.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 0.48);
    } else {
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.35);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.07 * attenuation, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(f);
      f.connect(g);
      g.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 0.4);
    }
  }

  public playCameraShutter() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [0, 0.06].forEach((t, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 2400 : 1800, now + t);
      g.gain.setValueAtTime(0.09, now + t);
      g.gain.exponentialRampToValueAtTime(0.001, now + t + 0.025);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + t);
      osc.stop(now + t + 0.03);
    });
  }

  public playUiClick() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.03);
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playSteelPing(bullseye: boolean) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const base = bullseye ? 1480 : 940;
    [1, 1.47, 2.13].forEach((mult, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(base * mult, now);
      g.gain.setValueAtTime(bullseye ? 0.16 / (idx + 1) : 0.11 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + (bullseye ? 0.55 : 0.34));
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.6);
    });
  }

  public playClayLaunch() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playClayShatter() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.18);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 3100;
    hp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.value = 0.22;
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playRemoteGunshot(distanceM: number, type: 'rifle' | 'shotgun') {
    if (!this.ctx || !this.masterGain) return;
    const atten = Math.max(0.03, Math.min(0.65, 1 - distanceM / 340));
    const now = this.ctx.currentTime;
    const dur = 0.65;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / this.ctx.sampleRate;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 5.2);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(420, (type === 'rifle' ? 2800 : 2100) * (1 - distanceM / 420));
    const g = this.ctx.createGain();
    g.gain.value = 0.45 * atten;
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playBowRelease() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Crisp string twang + carbon shaft air whoosh
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.14);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);

    const dur = 0.2;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / this.ctx.sampleRate;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 14);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850, now);
    bp.frequency.exponentialRampToValueAtTime(720, now + 0.18);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.value = 0.22;
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
  }
  // Continuous Vehicle Audio (ATV engine, outboard motorboat, wake hiss, oar strokes)
  private vehicleNodes: {
    gain: GainNode;
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    lfo: OscillatorNode;
    lfoGain: GainNode;
    filter: BiquadFilterNode;
    wakeGain: GainNode;
    wakeFilter: BiquadFilterNode;
  } | null = null;
  private lastOarStrokeTime = 0;

  private ensureVehicleNodes() {
    if (!this.ctx || !this.masterGain || this.vehicleNodes) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 48;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 96;

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.45;

    // Gentle engine chug / putt-putt amplitude modulation
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 9;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 8;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    // Water wake splash hiss (used when sailing boats across water)
    const bufLen = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const wakeSrc = ctx.createBufferSource();
    wakeSrc.buffer = buf;
    wakeSrc.loop = true;
    const wakeFilter = ctx.createBiquadFilter();
    wakeFilter.type = 'bandpass';
    wakeFilter.frequency.value = 620;
    wakeFilter.Q.value = 0.85;
    const wakeGain = ctx.createGain();
    wakeGain.gain.value = 0;
    wakeSrc.connect(wakeFilter);
    wakeFilter.connect(wakeGain);
    wakeGain.connect(this.masterGain);

    osc1.start();
    osc2.start();
    lfo.start();
    wakeSrc.start();

    this.vehicleNodes = { gain, osc1, osc2, lfo, lfoGain, filter, wakeGain, wakeFilter };
  }

  public playOarStroke() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = 0.42;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.sin(t * Math.PI) * (1 - t * 0.35);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + dur * 0.45);
    bp.frequency.exponentialRampToValueAtTime(340, now + dur);
    bp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.value = 0.14;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public updateVehicleAudio(
    kind: 'atv' | 'boat_motor' | 'boat_row' | null,
    speedRatio: number,
    throttleAbs: number,
    onWater: boolean
  ) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (!kind) {
      if (this.vehicleNodes) {
        this.vehicleNodes.gain.gain.setTargetAtTime(0, now, 0.12);
        this.vehicleNodes.wakeGain.gain.setTargetAtTime(0, now, 0.12);
      }
      return;
    }

    const sr = Math.max(0, Math.min(1, speedRatio));
    const th = Math.max(0, Math.min(1, throttleAbs));

    if (kind === 'boat_row') {
      if (this.vehicleNodes) {
        this.vehicleNodes.gain.gain.setTargetAtTime(0, now, 0.1);
        this.vehicleNodes.wakeGain.gain.setTargetAtTime(onWater ? sr * 0.055 : 0, now, 0.15);
        this.vehicleNodes.wakeFilter.frequency.setTargetAtTime(480 + sr * 420, now, 0.15);
      }
      if (sr > 0.14 && now - this.lastOarStrokeTime > 1.12 - sr * 0.25) {
        this.lastOarStrokeTime = now;
        if (onWater) this.playOarStroke();
      }
      return;
    }

    this.ensureVehicleNodes();
    const v = this.vehicleNodes;
    if (!v) return;

    if (kind === 'atv') {
      // Warm single-cylinder 4x4 ATV idle & revving rumble
      const baseHz = 44 + sr * 72 + th * 18;
      v.osc1.type = 'sawtooth';
      v.osc2.type = 'triangle';
      v.osc1.frequency.setTargetAtTime(baseHz, now, 0.08);
      v.osc2.frequency.setTargetAtTime(baseHz * 2.01, now, 0.08);
      v.lfo.frequency.setTargetAtTime(11 + sr * 18, now, 0.08);
      v.lfoGain.gain.setTargetAtTime(6 + sr * 9, now, 0.08);
      v.filter.frequency.setTargetAtTime(210 + sr * 460 + th * 160, now, 0.09);
      v.filter.Q.setTargetAtTime(1.8, now, 0.08);
      v.gain.gain.setTargetAtTime(0.055 + sr * 0.075 + th * 0.025, now, 0.09);
      v.wakeGain.gain.setTargetAtTime(sr * 0.025, now, 0.12);
      v.wakeFilter.frequency.setTargetAtTime(340 + sr * 380, now, 0.12);
    } else {
      // Throaty low aquatic outboard boat motor chug + water wake hiss
      const baseHz = 36 + sr * 52 + th * 14;
      v.osc1.type = 'sawtooth';
      v.osc2.type = 'sine';
      v.osc1.frequency.setTargetAtTime(baseHz, now, 0.1);
      v.osc2.frequency.setTargetAtTime(baseHz * 0.5, now, 0.1);
      v.lfo.frequency.setTargetAtTime(6.5 + sr * 13, now, 0.1);
      v.lfoGain.gain.setTargetAtTime(7 + sr * 6, now, 0.1);
      v.filter.frequency.setTargetAtTime(165 + sr * 310 + th * 95, now, 0.11);
      v.filter.Q.setTargetAtTime(2.2, now, 0.1);
      v.gain.gain.setTargetAtTime(0.048 + sr * 0.068 + th * 0.02, now, 0.11);
      v.wakeGain.gain.setTargetAtTime(onWater ? 0.015 + sr * 0.075 : sr * 0.03, now, 0.15);
      v.wakeFilter.frequency.setTargetAtTime(onWater ? 640 + sr * 620 : 320, now, 0.15);
    }
  }

  public stopVehicleAudio() {
    this.updateVehicleAudio(null, 0, 0, false);
  }
}

export const audioEngine = new WildernessAudioEngine();
