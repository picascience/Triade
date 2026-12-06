/** Bruitages uniquement (aucune musique) : fichiers CC0 Kenney + sons synthétisés. */
const URLS = import.meta.glob('../assets/sons/*.ogg', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export type Boucle = 'feu' | 'sirene' | 'vent' | 'foule';

class Son {
  private ctx: AudioContext | null = null; private maitre!: GainNode; private bufs = new Map<string, AudioBuffer>();
  private boucles = {} as Record<Boucle, GainNode>; private voulu: Record<Boucle, number> = { feu: 0, sirene: 0, vent: 0.5, foule: 0 };
  private dernier = new Map<string, number>(); private bruit!: AudioBuffer;
  muet = localStorage.getItem('triade.muet') === '1';

  /** À appeler au premier clic : les navigateurs bloquent le son avant. */
  async demarrer() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()); this.maitre = c.createGain(); this.maitre.gain.value = this.muet ? 0 : 0.8;
    this.maitre.connect(c.createDynamicsCompressor()).connect(c.destination);
    this.synthese();
    for (const b of Object.keys(this.voulu) as Boucle[]) this.boucle(b, this.voulu[b]);
    await Promise.all(Object.entries(URLS).map(async ([k, u]) => {
      try { this.bufs.set(/([^/]+)\.ogg$/.exec(k)![1], await c.decodeAudioData(await (await fetch(u)).arrayBuffer())); } catch { /* un son manquant ne doit jamais bloquer */ }
    }));
  }
  basculer() {
    this.muet = !this.muet; localStorage.setItem('triade.muet', this.muet ? '1' : '0');
    if (this.ctx) this.maitre.gain.setTargetAtTime(this.muet ? 0 : 0.8, this.ctx.currentTime, 0.05);
    return this.muet;
  }
  jouer(nom: string, v = 0.6, vitesse = 1, espacement = 0.04) {
    const c = this.ctx, b = this.bufs.get(nom); if (!c || !b || this.muet) return;
    const t = c.currentTime; if (t - (this.dernier.get(nom) ?? -9) < espacement) return; this.dernier.set(nom, t);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = vitesse; g.gain.value = v; s.connect(g).connect(this.maitre); s.start();
  }
  /** Bip court synthétisé. */
  bip(f: number, duree = 0.08, v = 0.1, type: OscillatorType = 'square', quand = 0, f2 = f) {
    const c = this.ctx; if (!c || this.muet) return;
    const t = c.currentTime + quand, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + duree);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + duree);
    o.connect(g).connect(this.maitre); o.start(t); o.stop(t + duree + 0.02);
  }
  calcul() { this.bip(700 + Math.random() * 1500, 0.04, 0.035); }
  frappe() { this.bip(1900 + Math.random() * 300, 0.012, 0.014); }
  vote(v: string) {
    if (v === 'POUR') { this.bip(520, 0.3, 0.12, 'triangle', 0, 780); this.jouer('confirmation_002', 0.5); }
    else if (v === 'CONTRE') { this.bip(300, 0.35, 0.14, 'sawtooth', 0, 150); this.jouer('error_004', 0.5); }
    else { this.bip(360, 0.22, 0.12, 'triangle'); this.jouer('question_002', 0.4); }
  }
  verdict(ok: boolean) {
    if (ok) { this.bip(392, 0.5, 0.17, 'triangle', 0, 820); this.jouer('powerUp7', 0.35); }
    else this.bip(420, 0.8, 0.18, 'sawtooth', 0, 92);
    this.choc(ok ? 0.5 : 0.8);
  }
  /** Coup sourd. */
  choc(v = 0.7) {
    const c = this.ctx; if (!c || this.muet) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.35); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g).connect(this.maitre); o.start(t); o.stop(t + 0.65);
  }
  explosion() {
    const c = this.ctx; if (!c || this.muet) return;
    const t = c.currentTime; if (t - (this.dernier.get('boum') ?? -9) < 0.12) return; this.dernier.set('boum', t);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.bruit; f.type = 'lowpass';
    f.frequency.setValueAtTime(1300, t); f.frequency.exponentialRampToValueAtTime(70, t + 1.1); g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    s.connect(f).connect(g).connect(this.maitre); s.start(t, Math.random()); s.stop(t + 1.4); this.choc(0.6);
  }
  alarme() { for (let i = 0; i < 3; i++) { this.bip(740, 0.22, 0.12, 'square', i * 0.5, 720); this.bip(560, 0.22, 0.12, 'square', i * 0.5 + 0.25, 545); } }
  boucle(b: Boucle, v: number) { this.voulu[b] = v; if (this.ctx && this.boucles[b]) this.boucles[b].gain.setTargetAtTime(v, this.ctx.currentTime, 0.8); }

  private synthese() {
    const c = this.ctx!, sr = c.sampleRate, buf = c.createBuffer(1, sr * 4, sr), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.bruit = buf;
    // Crépitement : souffle grave + petits claquements
    const cr = c.createBuffer(1, sr * 4, sr), k = cr.getChannelData(0); let grave = 0;
    for (let i = 0; i < k.length; i++) { grave = grave * 0.985 + (Math.random() * 2 - 1) * 0.015; k[i] = grave * 1.6; }
    for (let n = 0; n < 90; n++) { const p = Math.floor(Math.random() * (k.length - 900)), a = 0.15 + Math.random() * 0.6, l = 60 + Math.random() * 500; for (let i = 0; i < l; i++) k[p + i] += (Math.random() * 2 - 1) * a * Math.exp(-i / (l / 5)); }
    const src = (b: AudioBuffer) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.start(0, Math.random() * 3); return s; };
    const sortie = (b: Boucle) => { const g = c.createGain(); g.gain.value = 0; g.connect(this.maitre); this.boucles[b] = g; return g; };
    const filtre = (t: BiquadFilterType, f: number, q = 1) => { const x = c.createBiquadFilter(); x.type = t; x.frequency.value = f; x.Q.value = q; return x; };
    const lfo = (f: number, amp: number, cible: AudioParam) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = amp; o.connect(g).connect(cible); o.start(); };
    src(cr).connect(sortie('feu'));
    const fv = filtre('bandpass', 380, 0.7), gv = c.createGain(); gv.gain.value = 0.1; lfo(0.11, 160, fv.frequency); lfo(0.07, 0.045, gv.gain); src(buf).connect(fv).connect(gv).connect(sortie('vent'));
    // Rumeur lointaine : bruit filtré et ondulant (aucune voix)
    const ff = filtre('bandpass', 520, 1.4), gf = c.createGain(); gf.gain.value = 0.22; lfo(2.3, 0.06, gf.gain); lfo(0.4, 120, ff.frequency); src(buf).connect(ff).connect(filtre('lowpass', 900)).connect(gf).connect(sortie('foule'));
    const os = c.createOscillator(), gs = c.createGain(), fs = filtre('lowpass', 1500); os.type = 'triangle'; os.frequency.value = 820; gs.gain.value = 0.07; lfo(0.33, 260, os.frequency); os.connect(fs).connect(gs).connect(sortie('sirene')); os.start();
  }
}
export const son = new Son();
