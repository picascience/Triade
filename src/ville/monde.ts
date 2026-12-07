import * as THREE from 'three';
import { RAYON_GLSL, U, habiller, lisse, mix, rayonIle } from './rendu';
import type { Indicateurs } from '../simulation/types';

// ───────────── Ambiance : heures du jour × état de la ville ─────────────
type RVB = [number, number, number];
const hex = (h: string): RVB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as RVB;
interface Heure { haut: RVB; bas: RVB; soleil: RVB; force: number; ciel: number; nuit: number }
const H = (haut: string, bas: string, soleil: string, force: number, ciel: number, nuit: number): Heure => ({ haut: hex(haut), bas: hex(bas), soleil: hex(soleil), force, ciel, nuit });
const HEURES: [number, Heure][] = [
  [0.00, H('#0a1230', '#263a68', '#9db8ff', 1.5, 1.35, 1)],
  [0.17, H('#0e1738', '#33406e', '#9db8ff', 1.5, 1.35, 1)],
  [0.25, H('#4a6aa8', '#f2a57e', '#ffb27a', 2.0, 1.2, 0.5)],
  [0.34, H('#4b9bdc', '#d6e8ee', '#ffe6bd', 3.0, 1.7, 0)],
  [0.50, H('#3d94e0', '#cfeaf5', '#fff4e0', 3.3, 1.9, 0)],
  [0.66, H('#4b97d6', '#f0e3c8', '#ffe2ae', 3.1, 1.7, 0)],
  [0.75, H('#3d3f7d', '#ff9457', '#ff9a52', 2.3, 1.15, 0.45)],
  [0.83, H('#151d45', '#6b4a72', '#b59cff', 1.4, 1.25, 0.92)],
  [1.00, H('#0a1230', '#263a68', '#9db8ff', 1.5, 1.35, 1)],
];
/** Une heure différente à chaque loi. */
export const CYCLE = [0.34, 0.5, 0.67, 0.755, 0.92, 0.25];
export const heureDuTour = (t: number) => Math.floor((t - 1) / CYCLE.length) + CYCLE[(t - 1) % CYCLE.length] + ((t - 1) % CYCLE.length === 5 ? 1 : 0);

const m3 = (a: RVB, b: RVB, t: number): RVB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function heure(t: number): Heure {
  t = ((t % 1) + 1) % 1;
  let i = 0; while (i < HEURES.length - 2 && HEURES[i + 1][0] <= t) i++;
  const [ta, a] = HEURES[i], [tb, b] = HEURES[i + 1], k = lisse(ta, tb, t);
  return { haut: m3(a.haut, b.haut, k), bas: m3(a.bas, b.bas, k), soleil: m3(a.soleil, b.soleil, k), force: mix(a.force, b.force, k), ciel: mix(a.ciel, b.ciel, k), nuit: mix(a.nuit, b.nuit, k) };
}

export interface Humeur { utopie: number; dictature: number; chaos: number; smog: number; abandon: number }
export function humeur(i: Indicateurs): Humeur {
  const v = Object.values(i), moy = v.reduce((a, b) => a + b, 0) / 6;
  return {
    utopie: lisse(57, 70, moy) * lisse(30, 45, Math.min(...v)),
    dictature: lisse(38, 14, i.libertes) * lisse(42, 72, i.ordre),
    chaos: lisse(36, 12, i.ordre),
    smog: lisse(40, 12, i.environnement),
    abandon: lisse(34, 12, i.prosperite),
  };
}

/** Téléphone tenu droit : angle plus large pour garder toute la ville à l'écran. */
const FOV_PORTRAIT = 62;
export class Monde {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(34, 1, 1, 600);
  mat = habiller(new THREE.MeshLambertMaterial({ vertexColors: true }), true);
  soleil = new THREE.DirectionalLight(0xffffff, 3); hemi = new THREE.HemisphereLight(0xffffff, 0x667755, 1.5);
  lueurs: THREE.PointLight[] = [];
  humeur: Humeur = { utopie: 0, dictature: 0, chaos: 0, smog: 0, abandon: 0 };
  private hCible: Humeur = { ...this.humeur };
  temps = 0; t = CYCLE[0]; tCible = CYCLE[0]; nuit = 0;
  private ciel: THREE.ShaderMaterial; private eau: THREE.ShaderMaterial; private nuages: THREE.Group; private matNuage: THREE.MeshLambertMaterial;

  // Caméra orbitale
  cam = { lacet: 0.7, tangage: 0.5, dist: 92, x: 0, y: 1, z: 0 };
  vise = { ...this.cam };
  orbite = true; vitesse = 0.035; secousse = 0;
  private glisse: { x: number; y: number } | null = null; private manuel = 0; private decalY = 0; decalage = 0; private decX = 0; decalageX = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 0.92;
    this.scene.fog = new THREE.Fog(0xffffff, 95, 330);

    const s = this.soleil; s.castShadow = true; s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 10, far: 190 });
    s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05; this.scene.add(s, s.target, this.hemi);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xff7a20, 0, 22, 1.6); this.lueurs.push(l); this.scene.add(l); }

    this.ciel = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { haut: { value: new THREE.Vector3() }, bas: { value: new THREE.Vector3() }, astre: { value: new THREE.Vector3() }, coul: { value: new THREE.Vector3() }, nuit: { value: 0 }, temps: U.uTemps },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 haut, bas, astre, coul; uniform float nuit, temps;
        float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
        void main(){ vec3 n = normalize(d); float y = max(n.y, 0.);
          vec3 c = mix(bas, haut, pow(smoothstep(0., .55, y), .75));
          float s = max(dot(n, astre), 0.);
          c += coul * (pow(s, 900.) * 1.4 + pow(s, 40.) * .28 + pow(s, 6.) * .12) * (1. - nuit * .45);
          vec3 g = floor(n * 130.); float e = step(.9965, h3(g)) * smoothstep(.06, .3, n.y) * nuit;
          c += e * (.5 + .5 * sin(temps * 2. + h3(g.yzx) * 40.));
          gl_FragColor = vec4(c, 1.); }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), this.ciel); dome.frustumCulled = false; dome.renderOrder = -10; this.scene.add(dome);

    this.eau = new THREE.ShaderMaterial({
      uniforms: { temps: U.uTemps, fond: { value: new THREE.Vector3() }, clair: { value: new THREE.Vector3() }, brume: { value: new THREE.Vector3() }, astre: { value: new THREE.Vector3() }, coul: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform float temps; uniform vec3 fond, clair, brume, astre, coul; ${RAYON_GLSL}
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(0.,1.,57.,58.)+dot(i,vec2(1.,57.)))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
        void main(){ float r = length(w.xz), a = atan(w.z, w.x), b = r - rayonIle(a) ;
          float v = n2(w.xz*.22 + temps*.12) * .6 + n2(w.xz*.55 - temps*.17) * .4;
          vec3 c = mix(clair, fond, smoothstep(0., 26., b + v * 6.));
          c += (smoothstep(.62,.8,v)) * .05;
          float ec = sin(b * 1.5 - temps * 1.1 + v * 5.);
          c = mix(c, vec3(1.) * (.55 + .45 * dot(brume, vec3(.33))), smoothstep(.75,.98,ec) * smoothstep(5.5, .6, b) * .55);
          vec3 vue = normalize(cameraPosition - w);
          vec3 nn = normalize(vec3((n2(w.xz*1.4+temps*.5)-.5)*.34, 1., (n2(w.zx*1.4-temps*.45)-.5)*.34));
          float sp = pow(max(dot(reflect(-vue, nn), astre), 0.), 70.);
          c += coul * sp * .6;
          c = mix(c, brume, smoothstep(95., 290., distance(cameraPosition, w)));
          gl_FragColor = vec4(c, 1.); }`,
    });
    const mer = new THREE.Mesh(new THREE.CircleGeometry(520, 64).rotateX(-Math.PI / 2), this.eau); mer.position.y = -1.05; this.scene.add(mer);

    this.scene.add(this.ile());
    this.matNuage = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false });
    this.nuages = new THREE.Group();
    const boule = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group(), a = i / 9 * 6.28, R = 85 + (i * 37) % 60;
      for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(boule, this.matNuage); m.position.set((k - 2) * 3.4, ((k * 13) % 5) * 0.3, ((k * 7) % 4) - 2); const e = 2.2 + ((k * 5 + i) % 4) * 0.8; m.scale.set(e * 1.4, e * 0.75, e); g.add(m); }
      g.position.set(Math.cos(a) * R, 20 + (i * 11) % 17, Math.sin(a) * R); g.rotation.y = -a; this.nuages.add(g);
    }
    this.scene.add(this.nuages);
    this.souris(canvas);
    addEventListener('resize', () => this.taille()); this.taille();
  }

  private ile() {
    const pos: number[] = [], col: number[] = [], glow: number[] = [], idx: number[] = [], A = 120;
    const anneaux: [number, number, string, number][] = [[0, 0, '#86bb58', -2], [0.5, 0, '#86bb58', -2], [0.84, 0, '#7db353', -2], [0.93, -0.08, '#74a94d', -2], [0.955, -0.42, '#d9c48f', 0], [1.0, -0.85, '#e6d3a1', 0], [1.04, -1.3, '#c9b684', 0], [1.12, -3.5, '#8f8560', 0]];
    const c = new THREE.Color();
    anneaux.forEach(([k, y, h, g], r) => {
      for (let i = 0; i < A; i++) {
        const a = i / A * Math.PI * 2, R = rayonIle(a) * k, j = r > 1 ? (Math.sin(i * 12.9 + r * 7.7) * 0.5) * 0.12 : 0;
        pos.push(Math.cos(a) * R, y + j * (r > 3 ? 1.4 : 0.3), Math.sin(a) * R);
        c.set(h).offsetHSL(0, 0, Math.sin(i * 7.3 + r * 3) * 0.012).toArray(col, col.length); glow.push(g);
      }
      if (r) for (let i = 0; i < A; i++) { const p = (r - 1) * A + i, q = (r - 1) * A + (i + 1) % A, s = r * A + i, t = r * A + (i + 1) % A; idx.push(p, q, s, q, t, s); }
    });
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
    g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals();
    const m = new THREE.Mesh(g, habiller(new THREE.MeshLambertMaterial({ vertexColors: true }), false)); m.receiveShadow = true; return m;
  }

  fixerHumeur(i: Indicateurs, direct = false) { this.hCible = humeur(i); if (direct) this.humeur = { ...this.hCible }; }
  fixerHumeurBrute(h: Partial<Humeur>) { this.hCible = { utopie: 0, dictature: 0, chaos: 0, smog: 0, abandon: 0, ...h }; }
  fixerHeure(t: number, direct = false) { this.tCible = t; if (direct) this.t = t; }

  private ambiance(dt: number) {
    const k = 1 - Math.exp(-dt * 0.9);
    for (const c of Object.keys(this.humeur) as (keyof Humeur)[]) this.humeur[c] += (this.hCible[c] - this.humeur[c]) * k;
    this.t += (this.tCible - this.t) * (1 - Math.exp(-dt * 0.8));
    const h = heure(this.t), m = this.humeur, jour = 1 - h.nuit * 0.7;
    let haut = h.haut, bas = h.bas, sol = h.soleil;
    const teinter = (a: string, b: string, s: string, f: number) => { if (f < 0.004) return; const d = 0.28 + 0.72 * jour, A = hex(a).map(x => x * d) as RVB, B = hex(b).map(x => x * d) as RVB; haut = m3(haut, A, f); bas = m3(bas, B, f); sol = m3(sol, hex(s), f * 0.8); };
    teinter('#4aa3e0', '#ffe3a1', '#ffdf9a', m.utopie * 0.6);
    teinter('#7c8894', '#b4bcc2', '#d5e0ea', m.abandon * 0.55);
    teinter('#b9783a', '#e8ab62', '#ffbc70', m.smog * 0.8);
    teinter('#5d6c79', '#9fb0bd', '#cfe0f2', m.dictature * 0.9);
    teinter('#2c1210', '#c8452a', '#ff7a48', m.chaos * 0.88);
    U.uSat.value = 1 + m.utopie * 0.22 - m.dictature * 0.6 - m.abandon * 0.35 - m.smog * 0.15;
    U.uTeinte.value.setRGB(1 + m.dictature * 0.12 + m.utopie * 0.06 + m.chaos * 0.1 + m.smog * 0.06, 1 + m.utopie * 0.03 + m.dictature * 0.14 - m.chaos * 0.07, 1 - m.utopie * 0.04 + m.dictature * 0.2 - m.chaos * 0.12 - m.smog * 0.14);
    U.uMort.value = Math.min(1, m.smog * 0.95 + m.abandon * 0.3 + m.chaos * 0.25);
    U.uFroid.value = m.dictature;
    this.nuit = Math.max(h.nuit, m.chaos * 0.6, m.dictature * 0.45); U.uNuit.value = this.nuit;

    const az = 0.9 + (this.t % 1 - 0.5) * 2.2, el = mix(0.62, 0.95, Math.max(0, Math.sin((this.t % 1) * Math.PI * 2 - Math.PI / 2)));
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    this.soleil.position.copy(dir).multiplyScalar(95);
    this.soleil.color.setRGB(...sol, THREE.SRGBColorSpace); this.soleil.intensity = h.force * (1 - m.dictature * 0.25 - m.chaos * 0.3);
    this.hemi.color.setRGB(...m3(haut, [1, 1, 1], 0.45), THREE.SRGBColorSpace); this.hemi.groundColor.setRGB(...m3(bas, [0.3, 0.33, 0.25], 0.6), THREE.SRGBColorSpace); this.hemi.intensity = h.ciel * 1.45;
    const u = this.ciel.uniforms; u.haut.value.set(...haut); u.bas.value.set(...bas); u.nuit.value = h.nuit * (1 - Math.max(m.chaos, m.smog)); u.coul.value.set(...sol);
    u.astre.value.set(Math.cos(az) * Math.cos(el * 0.45), Math.sin(el * 0.45), Math.sin(az) * Math.cos(el * 0.45));
    const f = this.scene.fog as THREE.Fog; f.color.setRGB(...bas, THREE.SRGBColorSpace);
    f.near = mix(110, 62, Math.max(m.smog, m.chaos * 0.6)); f.far = mix(340, 190, Math.max(m.smog, m.chaos * 0.6));
    const e = this.eau.uniforms, d = 0.22 + 0.78 * (1 - h.nuit); e.brume.value.set(...bas); e.astre.value.copy(u.astre.value); e.coul.value.set(...sol);
    e.fond.value.set(...m3(m3([0.08 * d, 0.36 * d, 0.55 * d], [0.23 * d, 0.25 * d, 0.12 * d], m.smog), [0.2 * d, 0.24 * d, 0.28 * d], m.dictature * 0.8)); e.fond.value.lerp(new THREE.Vector3(0.2 * d, 0.1 * d, 0.1 * d), m.chaos * 0.8); e.clair.value.set(...m3(m3([0.27 * d, 0.71 * d, 0.76 * d], [0.45 * d, 0.42 * d, 0.2 * d], m.smog), [0.36 * d, 0.42 * d, 0.46 * d], m.dictature * 0.8)); e.clair.value.lerp(new THREE.Vector3(0.42 * d, 0.2 * d, 0.15 * d), m.chaos * 0.75);
    this.matNuage.color.setRGB(...m3(bas, [1, 1, 1], 0.55 * jour), THREE.SRGBColorSpace);
  }

  private souris(c: HTMLCanvasElement) {
    const doigts = new Map<number, { x: number; y: number }>(); let ecart = 0;
    const mesure = () => { const [p, q] = [...doigts.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
    c.addEventListener('pointerdown', e => { doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (doigts.size === 2) ecart = mesure(); this.glisse = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', e => {
      if (doigts.has(e.pointerId)) doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (doigts.size === 2) { const n = mesure(); this.vise.dist = Math.max(20, Math.min(130, this.vise.dist * ecart / Math.max(1, n))); ecart = n; this.manuel = 4; return; } // pincer pour zoomer
      if (!this.glisse || doigts.size > 1) return;
      this.vise.lacet -= (e.clientX - this.glisse.x) * 0.005; this.vise.tangage = Math.max(0.16, Math.min(1.3, this.vise.tangage + (e.clientY - this.glisse.y) * 0.004));
      this.glisse = { x: e.clientX, y: e.clientY }; this.manuel = 4;
    });
    const fin = (e: PointerEvent) => { doigts.delete(e.pointerId); const r = [...doigts.values()][0]; this.glisse = r ? { ...r } : null; };
    c.addEventListener('pointerup', fin); c.addEventListener('pointercancel', fin);
    c.addEventListener('wheel', e => { e.preventDefault(); this.vise.dist = Math.max(20, Math.min(130, this.vise.dist * Math.exp(e.deltaY * 0.0011))); this.manuel = 4; }, { passive: false });
  }
  /** Plan large / plongée vers un point. */
  viser(p: Partial<typeof this.vise>) { if (this.manuel > 0 && p.lacet === undefined) { const { x, y, z } = { ...this.vise, ...p }; Object.assign(this.vise, { x, y, z, dist: p.dist ?? this.vise.dist }); return; } Object.assign(this.vise, p); }
  planLarge() { this.viser({ x: 0, y: 1.5, z: 0, dist: 90, tangage: 0.5 }); }

  private fovBase = 0;
  qualite = matchMedia('(pointer: coarse)').matches ? 1.25 : 1.5;
  taille() {
    this.fovBase ||= this.camera.fov;
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.qualite)); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.fov = w < h ? FOV_PORTRAIT : this.fovBase; this.camera.updateProjectionMatrix();
  }
  private niveau = 0;
  alleger() { this.niveau++; if (this.niveau === 1) this.qualite = 1; else if (this.niveau === 2) { this.soleil.shadow.mapSize.set(1024, 1024); this.soleil.shadow.map?.dispose(); this.soleil.shadow.map = null; } else if (this.niveau === 3) this.qualite = 0.75; else if (this.niveau === 4) this.soleil.castShadow = false; else return; this.taille(); }
  avancer(dt: number) {
    this.temps += dt; U.uTemps.value = this.temps; this.ambiance(dt);
    this.manuel = Math.max(0, this.manuel - dt);
    if (this.orbite && !this.glisse && this.manuel <= 0) this.vise.lacet += this.vitesse * dt;
    const k = 1 - Math.exp(-dt * (this.manuel > 0 ? 9 : 1.9)), c = this.cam, v = this.vise;
    for (const n of Object.keys(c) as (keyof typeof c)[]) c[n] += (v[n] - c[n]) * k;
    this.secousse = Math.max(0, this.secousse - dt * 1.6);
    const s = this.secousse * this.secousse * 0.5, r = () => (Math.random() - 0.5) * s;
    this.camera.position.set(c.x + Math.sin(c.lacet) * Math.cos(c.tangage) * c.dist + r(), c.y + Math.sin(c.tangage) * c.dist + r(), c.z + Math.cos(c.lacet) * Math.cos(c.tangage) * c.dist + r());
    this.camera.lookAt(c.x, c.y, c.z);
    this.decalY += (this.decalage - this.decalY) * (1 - Math.exp(-dt * 3));
    // Décale l'image vers le haut quand un panneau occupe le bas de l'écran.
    this.decX += (this.decalageX - this.decX) * (1 - Math.exp(-dt * 2));
    if (Math.abs(this.decalY) + Math.abs(this.decX) > 0.002) this.camera.setViewOffset(innerWidth, innerHeight, this.decX * innerWidth, this.decalY * innerHeight, innerWidth, innerHeight); else this.camera.clearViewOffset();
    this.nuages.rotation.y += dt * 0.006;
  }
  private paire = false;
  /** Les ombres ne sont recalculées qu'une image sur deux : deux fois moins de travail, invisible à l'œil. */
  dessiner() { this.paire = !this.paire; this.renderer.shadowMap.needsUpdate = this.paire; this.renderer.render(this.scene, this.camera); }
}
