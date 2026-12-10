// Efectos de sonido sintetizados con Web Audio (sin archivos): navegación, confirmación,
// clic mecánico de los botones y un acorde de arranque. Se activa con la primera interacción.

export class Sfx {
  constructor({ volume = 0.6, muted = false } = {}) {
    this.ctx = null;
    this.master = null;
    this.volume = volume;
    this.muted = muted;
    this.noise = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.#applyVolume();
      const len = Math.floor(this.ctx.sampleRate * 0.05);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === "running";
  }

  setVolume(v) {
    this.volume = Math.min(1, Math.max(0, v));
    this.#applyVolume();
  }

  setMuted(m) {
    this.muted = m;
    this.#applyVolume();
  }

  #applyVolume() {
    if (!this.master) return;
    const v = this.muted ? 0 : this.volume * this.volume * 0.55;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  #tone({ freq, to = freq, dur = 0.08, type = "sine", gain = 0.1, delay = 0, attack = 0.004 }) {
    const { ctx } = this;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  #click(freq = 2600, gain = 0.22, dur = 0.018) {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = 2.2;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  play(name) {
    if (!this.ready) return;
    switch (name) {
      case "move":
        this.#tone({ freq: 1560, to: 1240, dur: 0.05, gain: 0.07 });
        this.#tone({ freq: 3120, to: 2480, dur: 0.03, gain: 0.015 });
        break;
      case "open":
        this.#tone({ freq: 880, dur: 0.12, gain: 0.08 });
        this.#tone({ freq: 1320, dur: 0.16, gain: 0.07, delay: 0.05 });
        break;
      case "toggle":
        this.#tone({ freq: 1180, dur: 0.07, gain: 0.07 });
        this.#tone({ freq: 1770, dur: 0.06, gain: 0.03, delay: 0.03 });
        break;
      case "back":
        this.#tone({ freq: 1100, to: 700, dur: 0.1, gain: 0.07 });
        break;
      case "bump":
        this.#tone({ freq: 190, to: 140, dur: 0.07, type: "triangle", gain: 0.16 });
        break;
      case "press":
        this.#click(2400, 0.2, 0.016);
        break;
      case "release":
        this.#click(3600, 0.07, 0.012);
        break;
      case "boot":
        this.#boot();
        break;
    }
  }

  #boot() {
    const { ctx } = this;
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(300, t);
    lp.frequency.exponentialRampToValueAtTime(3200, t + 1.2);
    lp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    lp.connect(g).connect(this.master);
    for (const [f, d] of [[220, -4], [277.18, 3], [329.63, -2], [440, 4], [659.25, -3]]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.detune.value = d;
      o.connect(lp);
      o.start(t);
      o.stop(t + 3);
    }
    this.#tone({ freq: 1760, dur: 1.4, gain: 0.018, delay: 0.55, attack: 0.3 });
  }
}
