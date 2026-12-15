/* Sons et musique, 100 % générés dans le navigateur (WebAudio) : pas de fichier à charger.
   Ambiance (vent, foule, oiseaux), remontées, moteurs, bip de recul, sirène, canons, pas / skis, interface, musique douce. */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class GameAudio {
  constructor() { this.on = true; this.vol = 0.6; this.music = true; this.ctx = null; this.t = { bird: 3, step: 0, beep: 0, note: 2, pad: 0, siren: 0 }; this.n = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC()), mk = (t, f, q) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    this.master = c.createGain(); this.master.gain.value = this.on ? this.vol : 0;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.music ? 0.32 : 0; this.musicBus.connect(this.master);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let b0 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = (w * 0.4 + b0 * 6) * 0.5; }      // bruit rose approché
    this.noiseBuf = buf;
    const loop = (filters, g0 = 0) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const g = c.createGain(); g.gain.value = g0; let n = s; for (const f of filters) { n.connect(f); n = f; } n.connect(g); g.connect(this.sfxBus); s.start(); return g; };
    this.wind = loop([mk("lowpass", 500), mk("highpass", 80)]);
    this.windLfo = c.createOscillator(); this.windLfo.frequency.value = 0.13; const lg = c.createGain(); lg.gain.value = 180; this.windLfo.connect(lg);
    this.windF = c.createBiquadFilter(); this.windF.type = "lowpass"; this.windF.frequency.value = 600; lg.connect(this.windF.frequency); this.windLfo.start();
    this.crowd = loop([mk("bandpass", 650, 0.7)]); this.liftHum = loop([mk("bandpass", 260, 1.4)]);
    this.hiss = loop([mk("highpass", 3200)]); this.swish = loop([mk("bandpass", 1500, 0.6)]);
    this.eng = c.createOscillator(); this.eng.type = "sawtooth"; this.eng.frequency.value = 50; const ef = mk("lowpass", 220), eg = (this.engG = c.createGain()); eg.gain.value = 0; this.eng.connect(ef); ef.connect(eg); eg.connect(this.sfxBus); this.eng.start();
    this.sir = c.createOscillator(); this.sir.type = "triangle"; this.sir.frequency.value = 700; this.sirG = c.createGain(); this.sirG.gain.value = 0; this.sir.connect(this.sirG); this.sirG.connect(this.sfxBus); this.sir.start();
    this.cable = c.createOscillator(); this.cable.type = "sine"; this.cable.frequency.value = 62; this.cableG = c.createGain(); this.cableG.gain.value = 0; this.cable.connect(this.cableG); this.cableG.connect(this.sfxBus); this.cable.start();
  }
  set(on, vol, music) {
    this.on = on; this.vol = vol; this.music = music;
    if (this.ctx) { const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(on ? vol : 0, t, 0.05); this.musicBus.gain.setTargetAtTime(music ? 0.32 : 0, t, 0.3); }
  }
  /* --- petits sons ponctuels --- */
  tone(f0, f1, dur, type = "sine", vol = 0.2, delay = 0, bus = this.sfxBus) {
    const c = this.ctx; if (!c || !this.on) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  burst(f, dur, vol = 0.2, q = 1, type = "bandpass") {
    const c = this.ctx; if (!c || !this.on) return; const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.5;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(), t = c.currentTime;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl); fl.connect(g); g.connect(this.sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  sfx(name, gain = 1) {
    if (!this.ctx || !this.on) return;
    switch (name) {
      case "click": this.tone(1100, 700, 0.06, "sine", 0.12 * gain); break;
      case "toast": this.tone(880, 880, 0.12, "sine", 0.1 * gain); this.tone(1320, 1320, 0.2, "sine", 0.08 * gain, 0.09); break;
      case "cash": this.tone(1568, 1568, 0.09, "square", 0.05 * gain); this.tone(2093, 2093, 0.28, "square", 0.05 * gain, 0.08); this.burst(6000, 0.1, 0.05 * gain, 1, "highpass"); break;
      case "ticket": this.tone(1400, 1900, 0.07, "sine", 0.05 * gain); break;
      case "error": this.tone(180, 140, 0.22, "square", 0.1 * gain); break;
      case "thud": this.tone(110, 50, 0.25, "sine", 0.3 * gain); this.burst(300, 0.18, 0.15 * gain, 0.8, "lowpass"); break;
      case "horn": this.tone(310, 310, 0.35, "sawtooth", 0.08 * gain); this.tone(250, 250, 0.35, "sawtooth", 0.08 * gain); break;
      case "start": this.tone(120, 260, 0.9, "sawtooth", 0.1 * gain); this.tone(520, 520, 0.2, "triangle", 0.1 * gain, 0.05); break;
      case "stop": this.tone(260, 70, 1.1, "sawtooth", 0.09 * gain); break;
      case "alarm": this.tone(1000, 1000, 0.18, "square", 0.08 * gain); this.tone(1000, 1000, 0.18, "square", 0.08 * gain, 0.3); this.tone(1000, 1000, 0.18, "square", 0.08 * gain, 0.6); break;
      case "crash": this.tone(70, 30, 0.7, "sine", 0.35 * gain); this.burst(500, 0.8, 0.3 * gain, 0.6, "lowpass"); this.tone(420, 160, 0.5, "sawtooth", 0.07 * gain, 0.05); this.burst(3000, 0.4, 0.1 * gain, 2, "highpass"); break;
      case "clack": this.burst(900, 0.05, 0.12 * gain, 3); break;
      case "ski": this.burst(2200, 0.25, 0.08 * gain, 0.5); break;
      case "shot": this.burst(1800, 0.07, 0.16 * gain, 1.2); this.tone(900, 300, 0.08, "square", 0.04 * gain); break;
      case "cheer": this.burst(900, 0.9, 0.12 * gain, 0.5); this.burst(1500, 0.6, 0.06 * gain, 0.6); break;
    }
  }
  /* --- « tac-tac-tac » d'un véhicule sur les galets d'un pylône : net de près, éteint à ~48 m --- */
  clack(x, y, z, v) {
    const c = this.ctx, cam = this.cam; if (!c || !this.on || !cam) return;
    const d = Math.hypot(cam.x - x, cam.y - y, cam.z - z); if (d > 48) return;
    const g = Math.pow(1 - d / 48, 2.2); if (g < 0.02) return;
    const now = c.currentTime; this.clk = (this.clk || []).filter((e) => e > now); if (this.clk.length >= 6) return;
    const n = 8, dt = clamp(0.42 / Math.max(0.6, v), 0.05, 0.45), cut = 7000 / (1 + d / 10); this.clk.push(now + n * dt + 0.1);
    for (let i = 0; i < n; i++) {
      const t = now + 0.01 + i * dt * (1 + (Math.random() - 0.5) * 0.08), vol = 0.5 * g * (0.8 + Math.random() * 0.4) * (i === 0 || i === n - 1 ? 0.7 : 1);
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.9 + Math.random() * 0.4;
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1700 + Math.random() * 600; bp.Q.value = 1.3;
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = cut; const ga = c.createGain();
      ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(vol, t + 0.003); ga.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(bp); bp.connect(lp); lp.connect(ga); ga.connect(this.sfxBus); s.start(t, Math.random()); s.stop(t + 0.07);
      const o = c.createOscillator(), og = c.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(430 - Math.random() * 60, t); o.frequency.exponentialRampToValueAtTime(190, t + 0.05);
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.003); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.055); o.connect(og); og.connect(this.sfxBus); o.start(t); o.stop(t + 0.07);
    }
  }
  /* --- musique d'action de l'intro (26 s) : tout est programmé à l'avance sur l'horloge audio --- */
  introMusic(offset = 0, dur = 26) {
    this.init(); const c = this.ctx; if (!c || !this.on) return; this.stopIntro();
    const bus = (this.introBus = c.createGain()); bus.gain.value = 0.95; bus.connect(this.master);
    const T0 = c.currentTime + 0.05 - offset, B = 0.4, now = c.currentTime, X = (t) => Math.max(now, T0 + t);
    const osc = (type, f, t, d, v, lp) => {
      if (t + d < now) return; const o = c.createOscillator(), g = c.createGain(); let out = g; o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, X(t)); g.gain.exponentialRampToValueAtTime(v, X(t + 0.012)); g.gain.exponentialRampToValueAtTime(0.0001, X(t + d));
      if (lp) { const fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; o.connect(fl); fl.connect(g); } else o.connect(g);
      out.connect(bus); o.start(X(t)); o.stop(X(t) + d + 0.05);
    };
    const noise = (t, d, v, f, type = "highpass", f1 = f) => {
      if (t + d < now) return; const s = c.createBufferSource(); s.buffer = this.noiseBuf; const fl = c.createBiquadFilter(), g = c.createGain(); fl.type = type;
      fl.frequency.setValueAtTime(f, X(t)); fl.frequency.exponentialRampToValueAtTime(f1, X(t + d));
      g.gain.setValueAtTime(0.0001, X(t)); g.gain.exponentialRampToValueAtTime(v, X(t) + Math.min(0.02, d / 2)); g.gain.exponentialRampToValueAtTime(0.0001, X(t + d));
      s.connect(fl); fl.connect(g); g.connect(bus); s.start(X(t), Math.random()); s.stop(X(t) + d + 0.05);
    };
    const kick = (t) => { if (t + 0.3 < now) return; const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(160, X(t)); o.frequency.exponentialRampToValueAtTime(42, X(t + 0.22));
      g.gain.setValueAtTime(1, X(t)); g.gain.exponentialRampToValueAtTime(0.0001, X(t + 0.3)); o.connect(g); g.connect(bus); o.start(X(t)); o.stop(X(t + 0.35)); };
    const snare = (t) => { noise(t, 0.2, 0.5, 1900, "bandpass"); osc("triangle", 210, t, 0.12, 0.35); };
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // 1. montée : souffle qui grimpe + battements de cœur, puis choc à 1,6 s (arrivée du titre)
    noise(0, 1.6, 0.5, 300, "bandpass", 9000); kick(0.0); kick(0.4); kick(0.8); kick(1.0); kick(1.2); kick(1.4);
    noise(1.6, 2.2, 0.7, 6000, "highpass", 2500); osc("sine", 55, 1.6, 1.6, 0.9); osc("sawtooth", 110, 1.6, 1.2, 0.3, 500);
    // 2. morceau : la m (La mineur) — La, Fa, Do, Sol, un accord par mesure de 4 temps
    const roots = [45, 41, 48, 43], chords = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]];
    const bars = Math.floor((dur - 1.6) / (4 * B));
    for (let b = 0; b < bars; b++) {
      const t0 = 1.6 + b * 4 * B, r = roots[b % 4], ch = chords[b % 4], intense = b >= 2;
      for (let s = 0; s < 8; s++) osc("sawtooth", hz(r + (s % 4 === 3 ? 12 : 0)), t0 + s * B / 2, B / 2 * 0.9, 0.28, 520 + (s % 2) * 260);   // basse en croches
      for (let q = 0; q < 4; q++) { kick(t0 + q * B); noise(t0 + q * B + B / 2, 0.05, 0.16, 7500); }
      snare(t0 + B); snare(t0 + 3 * B);
      if (b >= 1) for (let s = 0; s < 16; s++) { if (s % 2) noise(t0 + s * B / 4, 0.03, 0.09, 8500); }
      if (intense) {                                                           // arpèges de synthé et accords puissants
        for (let s = 0; s < 16; s++) osc("square", hz(r + 24 + ch[s % 3] + (s % 8 > 4 ? 12 : 0)), t0 + s * B / 4, B / 4 * 0.8, 0.07, 3200);
        for (const iv of [0, 7, 12]) { osc("sawtooth", hz(r + 12 + iv), t0, B * 1.8, 0.1, 1800); osc("sawtooth", hz(r + 12 + iv) * 1.007, t0, B * 1.8, 0.1, 1800); }
      }
      if (b >= 4 && b % 2 === 0) osc("sawtooth", hz(r + 36), t0 + 2 * B, B * 1.5, 0.06, 2600);   // mélodie aiguë
    }
    // 3. fin : montée de cymbale puis coup final, fondu de sortie
    noise(dur - 2.0, 1.9, 0.5, 2000, "highpass", 9000); kick(dur - 0.6); osc("sine", 50, dur - 0.6, 1.0, 0.9); noise(dur - 0.6, 1.0, 0.6, 5000, "highpass", 3000);
    bus.gain.setValueAtTime(0.95, T0 + dur - 0.3); bus.gain.linearRampToValueAtTime(0, T0 + dur + 1.2);
    this._introT = setTimeout(() => this.stopIntro(), (dur - offset + 1.6) * 1000);
  }
  stopIntro() {
    clearTimeout(this._introT); const b = this.introBus; if (!b) return; this.introBus = null;
    const c = this.ctx; b.gain.cancelScheduledValues(c.currentTime); b.gain.setTargetAtTime(0, c.currentTime, 0.12); setTimeout(() => b.disconnect(), 800);
  }
  /* --- ambiance : appelée à chaque image --- */
  update(dt, s) {
    const c = this.ctx; this.cam = s.playing ? s.cam : null; if (!c || !this.on) return; const T = c.currentTime;
    const sm = (g, v, tc = 0.25) => g.gain.setTargetAtTime(v, T, tc);
    if (!s.playing) { sm(this.wind, 0.05); sm(this.crowd, 0); sm(this.liftHum, 0); sm(this.hiss, 0); sm(this.swish, 0); sm(this.engG, 0); sm(this.sirG, 0); sm(this.cableG, 0); this.musicTick(dt, s); return; }
    const cam = s.cam, fps = s.mode === "fps", alt = clamp((cam.y - 10) / 80, 0, 1);
    sm(this.wind, (0.045 + 0.07 * alt + (s.skiing ? 0.05 : 0) + 0.22 * (s.storm || 0)) * (s.night ? 0.8 : 1));
    this.windF.frequency.setTargetAtTime(500 + 700 * alt, T, 0.5);
    sm(this.crowd, clamp(s.skiers / 90, 0, 1) * 0.1 * Math.exp(-Math.hypot(cam.x - s.hub.x, cam.z - s.hub.z) / 260));
    let lg = 0, nearSpeed = 0; for (const l of s.lifts) if (l.running) { const k = Math.exp(-Math.hypot(cam.x - l.x, cam.z - l.z) / 110); if (k > lg) { lg = k; nearSpeed = l.speed; } }
    sm(this.liftHum, lg * 0.16); sm(this.cableG, lg * 0.035); this.cable.frequency.setTargetAtTime(48 + nearSpeed * 7, T, 0.4);
    this.liftHum.gain.value; let eg = 0, ef = 45, rev = false, sir = 0;
    for (const v of s.veh) {
      const k = Math.exp(-Math.hypot(cam.x - v.x, cam.z - v.z) / 55); if (v.active && k * (0.4 + v.v * 0.05) > eg) { eg = k * (0.4 + clamp(v.v, 0, 20) * 0.05); ef = 38 + v.v * 3.2; }
      if (v.rev && k > 0.25) rev = true; if (v.siren) sir = Math.max(sir, k);
    }
    sm(this.engG, clamp(eg, 0, 1) * 0.1); this.eng.frequency.setTargetAtTime(ef, T, 0.3);
    sm(this.sirG, sir * 0.09); const sirT = (T * 1.6) % 2 < 1; this.sir.frequency.setTargetAtTime(sirT ? 960 : 640, T, 0.03);
    this.t.beep -= dt; if (rev && this.t.beep <= 0) { this.t.beep = 0.9; this.tone(1000, 1000, 0.32, "square", 0.04); }
    let cg = 0; for (const q of s.cannons) cg = Math.max(cg, Math.exp(-Math.hypot(cam.x - q.x, cam.z - q.z) / 55)); sm(this.hiss, cg * 0.07);
    sm(this.swish, s.skiing ? clamp(s.speed / 16, 0, 1) * 0.16 : 0, 0.12);
    this.t.step -= dt; if (fps && s.moving && !s.skiing && this.t.step <= 0) { this.t.step = 0.42; this.burst(700 + Math.random() * 300, 0.09, 0.14, 0.7, "lowpass"); }
    this.t.bird -= dt; if (!s.night && s.summer && this.t.bird <= 0) { this.t.bird = 1.5 + Math.random() * 5; const f = 2400 + Math.random() * 1400; for (let i = 0; i < 2 + ((Math.random() * 3) | 0); i++) this.tone(f, f * 1.25, 0.08, "sine", 0.025, i * 0.12); }
    this.musicTick(dt, s);
  }
  /* musique d'ambiance douce : notes pentatoniques sur un accord qui change */
  musicTick(dt, s) {
    const c = this.ctx; if (!c || !this.music || !this.on) return;
    this.t.note -= dt; if (this.t.note > 0) return;
    const CH = [[0, 4, 7, 11], [-3, 0, 4, 7], [-5, -1, 2, 7], [-7, -3, 0, 4]], ch = CH[this.n >> 3 & 3], root = 220, st = (x) => root * Math.pow(2, x / 12);
    this.n++; this.t.note = 1.2 + Math.random() * 0.9;
    const x = ch[(Math.random() * ch.length) | 0] + (Math.random() < 0.4 ? 12 : 0), f = st(x);
    this.tone(f, f, 3.2, "sine", 0.1, 0, this.musicBus); this.tone(f * 2.003, f * 2.003, 2, "triangle", 0.02, 0.01, this.musicBus);
    if ((this.n & 7) === 1) for (const y of ch.slice(0, 3)) this.tone(st(y - 12), st(y - 12), 7, "sine", 0.05, 0, this.musicBus);
  }
}
