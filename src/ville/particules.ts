import * as THREE from 'three';

const URLS = import.meta.glob('../assets/fx/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const ORDRE = ['fire_01', 'fire_02', 'flame_01', 'flame_02', 'flame_03', 'flame_04', 'spark_04', 'light_01', 'star_08', 'circle_05',
  'smoke_04', 'smoke_07', 'smoke_08', 'blackSmoke00', 'blackSmoke06', 'blackSmoke12', 'explosion02', 'explosion05', 'whitePuff10', 'whitePuff15'];
export type Image = (typeof ORDRE)[number];
const COLS = 5, RANGS = 4, T = 200;

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; vie: number; t0: number; t1: number; rot: number; vr: number; img: number; r: number; g: number; b: number; a: number; grav: number; entree: number }
export interface OptP { v?: [number, number, number]; vie?: number; t0?: number; t1?: number; vr?: number; img: string; c?: [number, number, number]; a?: number; grav?: number; entree?: number }

class Couche {
  private ps: P[] = []; private geo = new THREE.InstancedBufferGeometry();
  private pos: THREE.InstancedBufferAttribute; private inf: THREE.InstancedBufferAttribute; private col: THREE.InstancedBufferAttribute;
  mesh: THREE.Mesh;
  constructor(public max: number, tex: THREE.Texture, additif: boolean) {
    const q = new THREE.PlaneGeometry(1, 1); this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position); this.geo.setAttribute('uv', q.attributes.uv);
    const at = (n: number, nom: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(nom, a); return a; };
    this.pos = at(4, 'iPos'); this.inf = at(2, 'iInf'); this.col = at(4, 'iCol'); this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additif ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { tex: { value: tex } },
      vertexShader: `attribute vec4 iPos, iCol; attribute vec2 iInf; varying vec2 u; varying vec4 c;
        void main(){ float s = sin(iInf.x), k = cos(iInf.x); vec2 p = mat2(k,-s,s,k) * position.xy * iPos.w;
          vec4 m = viewMatrix * vec4(iPos.xyz, 1.); m.xy += p; gl_Position = projectionMatrix * m; c = iCol;
          float col = mod(iInf.y, ${COLS}.), rang = floor(iInf.y / ${COLS}.); u = (vec2(col, ${RANGS - 1}. - rang) + uv * .98 + .01) / vec2(${COLS}., ${RANGS}.); }`,
      fragmentShader: 'uniform sampler2D tex; varying vec2 u; varying vec4 c; void main(){ vec4 t = texture2D(tex, u); gl_FragColor = vec4(t.rgb * c.rgb, t.a * c.a); if (gl_FragColor.a < .004) discard; }',
    });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additif ? 6 : 5;
  }
  ajouter(x: number, y: number, z: number, o: OptP) {
    if (this.ps.length >= this.max) return;
    const [vx, vy, vz] = o.v ?? [0, 0, 0], [r, g, b] = o.c ?? [1, 1, 1];
    this.ps.push({ x, y, z, vx, vy, vz, age: 0, vie: o.vie ?? 1, t0: o.t0 ?? 1, t1: o.t1 ?? 1, rot: Math.random() * 6.28, vr: o.vr ?? 0, img: Math.max(0, ORDRE.indexOf(o.img)), r, g, b, a: o.a ?? 1, grav: o.grav ?? 0, entree: o.entree ?? 0.12 });
  }
  avancer(dt: number) {
    const A = this.pos.array as Float32Array, I = this.inf.array as Float32Array, C = this.col.array as Float32Array;
    let n = 0;
    for (const p of this.ps) {
      p.age += dt; if (p.age >= p.vie) continue;
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      const k = p.age / p.vie, f = Math.min(1, k / p.entree) * (1 - k) * (k > 0.6 ? 1 : 1) * 1.25;
      A[n * 4] = p.x; A[n * 4 + 1] = p.y; A[n * 4 + 2] = p.z; A[n * 4 + 3] = p.t0 + (p.t1 - p.t0) * k;
      I[n * 2] = p.rot; I[n * 2 + 1] = p.img;
      C[n * 4] = p.r; C[n * 4 + 1] = p.g; C[n * 4 + 2] = p.b; C[n * 4 + 3] = p.a * Math.min(1, f);
      this.ps[n++] = p;
    }
    this.ps.length = n; this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const [at, t] of [[this.pos, 4], [this.inf, 2], [this.col, 4]] as const) { at.clearUpdateRanges(); at.addUpdateRange(0, n * t); at.needsUpdate = true; }
  }
  vider() { this.ps.length = 0; }
}

const R = (a = 1) => (Math.random() - 0.5) * 2 * a;
export class Particules {
  groupe = new THREE.Group(); private feux!: Couche; private fumees!: Couche;
  /** Teinte de la fumée claire selon l'heure (0 = nuit). */
  jour = 1;
  async charger() {
    const c = document.createElement('canvas'); c.width = COLS * T; c.height = RANGS * T; const x = c.getContext('2d')!;
    await Promise.all(ORDRE.map((nom, i) => new Promise<void>(ok => {
      const url = URLS[`../assets/fx/${nom}.png`], im = new Image(); if (!url) { console.warn('fx absent', nom); return ok(); }
      im.onload = () => { const k = Math.min((T - 8) / im.width, (T - 8) / im.height), w = im.width * k, h = im.height * k; x.drawImage(im, (i % COLS) * T + (T - w) / 2, Math.floor(i / COLS) * T + (T - h) / 2, w, h); ok(); };
      im.onerror = () => ok(); im.src = url;
    })));
    const t = new THREE.CanvasTexture(c); t.generateMipmaps = true;
    this.feux = new Couche(1400, t, true); this.fumees = new Couche(900, t, false);
    this.groupe.add(this.fumees.mesh, this.feux.mesh);
  }
  avancer(dt: number) { this.feux.avancer(dt); this.fumees.avancer(dt); }
  vider() { this.feux.vider(); this.fumees.vider(); }

  flamme(x: number, y: number, z: number, s = 1) {
    this.feux.ajouter(x + R(0.5 * s), y, z + R(0.5 * s), { img: ['fire_01', 'fire_02', 'flame_01', 'flame_02', 'flame_03', 'flame_04'][Math.floor(Math.random() * 6)], v: [R(0.15), 1.5 * s + Math.random(), R(0.15)], vie: 0.55 + Math.random() * 0.5, t0: 1.5 * s, t1: 0.5 * s, vr: R(1.4), c: [1, 0.42 + Math.random() * 0.22, 0.1], a: 0.85 });
    if (Math.random() < 0.15) this.feux.ajouter(x + R(0.6 * s), y, z + R(0.6 * s), { img: 'spark_04', v: [R(0.9), 3 + Math.random() * 2, R(0.9)], vie: 1.6, t0: 0.3, t1: 0.06, vr: 3, c: [1, 0.6, 0.2] });
  }
  fumeeNoire(x: number, y: number, z: number, s = 1) {
    this.fumees.ajouter(x + R(0.4), y, z + R(0.4), { img: ['blackSmoke00', 'blackSmoke06', 'blackSmoke12'][Math.floor(Math.random() * 3)], v: [0.7 + R(0.3), 1.8 + Math.random() * 0.8, 0.25 + R(0.3)], vie: 4.5 + Math.random() * 1.5, t0: 1.1 * s, t1: 5 * s, vr: R(0.4), c: [0.28, 0.26, 0.26], a: 0.6, entree: 0.1 });
  }
  fumee(x: number, y: number, z: number, s = 1, noir = 0) {
    const g = (0.92 - noir * 0.55) * (0.35 + 0.65 * this.jour);
    this.fumees.ajouter(x + R(0.05), y, z + R(0.05), { img: Math.random() < 0.5 ? 'whitePuff10' : 'whitePuff15', v: [0.35 + R(0.1), 0.75 + Math.random() * 0.3, 0.12 + R(0.1)], vie: 3.2, t0: 0.22 * s, t1: 1.25 * s, vr: R(0.4), c: [g, g * 0.98, g * 0.95], a: 0.42 });
  }
  poussiere(x: number, y: number, z: number, n = 8, s = 1) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 1.2 + Math.random() * 1.6; this.fumees.ajouter(x + Math.cos(a) * s * 0.9, y + 0.2, z + Math.sin(a) * s * 0.9, { img: Math.random() < 0.5 ? 'whitePuff10' : 'whitePuff15', v: [Math.cos(a) * v, 0.5 + Math.random() * 0.7, Math.sin(a) * v], vie: 1 + Math.random() * 0.5, t0: 0.5 * s, t1: 1.9 * s, vr: R(0.8), c: [0.78, 0.69, 0.56], a: 0.5 }); }
  }
  explosion(x: number, y: number, z: number) {
    for (let i = 0; i < 7; i++) this.feux.ajouter(x + R(0.8), y + Math.random(), z + R(0.8), { img: Math.random() < 0.5 ? 'explosion02' : 'explosion05', v: [R(1.6), 1 + Math.random() * 2, R(1.6)], vie: 0.5 + Math.random() * 0.3, t0: 1.2, t1: 4, vr: R(2), c: [1, 0.75, 0.4] });
    this.feux.ajouter(x, y + 0.5, z, { img: 'light_01', vie: 0.35, t0: 12, t1: 5, c: [1, 0.7, 0.35], entree: 0.02 });
    for (let i = 0; i < 12; i++) this.feux.ajouter(x, y + 0.5, z, { img: 'spark_04', v: [R(7), 4 + Math.random() * 6, R(7)], vie: 1.1, t0: 0.5, t1: 0.1, grav: 11, vr: 5, c: [1, 0.7, 0.3] });
    for (let i = 0; i < 4; i++) this.fumeeNoire(x + R(1), y + 0.6, z + R(1), 1.2);
  }
  eclat(x: number, y: number, z: number, c: [number, number, number], n = 14) {
    for (let i = 0; i < n; i++) this.feux.ajouter(x, y, z, { img: i % 2 ? 'star_08' : 'spark_04', v: [R(3), 1 + Math.random() * 4, R(3)], vie: 1.3 + Math.random() * 0.6, t0: 0.65, t1: 0.1, grav: 3, vr: R(5), c });
  }
  luciole(x: number, y: number, z: number, c: [number, number, number]) {
    this.feux.ajouter(x, y, z, { img: 'circle_05', v: [R(0.5), 0.5 + Math.random() * 0.4, R(0.5)], vie: 4, t0: 0.34, t1: 0.2, c, a: 0.8, entree: 0.3 });
  }
  halo(x: number, y: number, z: number, t: number, c: [number, number, number], a = 0.5, vie = 0.12) {
    this.feux.ajouter(x, y, z, { img: 'circle_05', vie, t0: t, t1: t, c, a, entree: 0.01 });
  }
}
