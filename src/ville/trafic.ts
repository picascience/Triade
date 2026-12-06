import * as THREE from 'three';
import type { Reserve } from './rendu';
import type { Particules } from './particules';
import type { Etat } from '../simulation/types';

const LIGNES = [-18, -6, 6, 18];
interface Auto { pf: string; slot: number; a: [number, number]; b: [number, number]; t: number; v: number; vmax: number; x: number; z: number; ry: number; urgence: boolean; gare: { x: number; z: number; ry: number } | null }

/** Petite circulation : chaque voiture roule de carrefour en carrefour, à droite. */
export class Trafic {
  private autos: Auto[] = []; private grille: number[] = LIGNES;
  constructor(private res: Record<string, Reserve>, private fx: Particules) {}
  vider() { for (const a of this.autos) this.res[a.pf].rendre(a.slot); this.autos = []; }

  regler(e: Etat, crise: boolean, feux: { x: number; z: number }[]) {
    this.grille = LIGNES;
    const n = e.population < 150 ? 0 : e.ere === 1 ? 0 : e.ere === 2 ? 3 : e.ere === 3 ? 14 : 30;
    const civiles = e.ere === 2 ? ['tractor'] : ['sedan', 'taxi', 'suv', 'hatchbackSports', 'van', 'truck', 'delivery', 'garbageTruck', 'sedan', 'taxi'];
    const police = (crise ? 6 : 0) + Math.min(4, e.visuels.filter(v => v === 'caserne').length * 2), pompiers = Math.min(3, feux.length), amb = e.visuels.includes('hopital') && e.ere >= 3 ? 1 : 0;
    const voulu: string[] = [];
    for (let i = 0; i < (crise ? Math.ceil(n * 0.35) : n); i++) voulu.push(civiles[i % civiles.length]);
    if (e.ere >= 2 || crise) for (let i = 0; i < police; i++) voulu.push('police');
    for (let i = 0; i < amb; i++) voulu.push('ambulance');
    this.vider();
    for (const v of voulu) this.ajouter('v_' + v, /police|ambulance/.test(v) && (crise || v === 'ambulance'), null);
    for (let i = 0; i < pompiers; i++) { const f = feux[Math.floor(i * feux.length / pompiers)], lx = LIGNES.reduce((a, b) => (Math.abs(b - f.x) < Math.abs(a - f.x) ? b : a)); this.ajouter('v_firetruck', true, { x: lx + 0.55, z: f.z, ry: i % 2 ? 0 : Math.PI }); }
  }
  private ajouter(pf: string, urgence: boolean, gare: Auto['gare']) {
    const slot = this.res[pf].prendre(Math.random()); if (slot < 0) return;
    const i = Math.floor(Math.random() * 4), j = Math.floor(Math.random() * 4), a: [number, number] = [i, j], b = this.voisin(a, null);
    const au: Auto = { pf, slot, a, b, t: Math.random(), v: 2, vmax: (pf === 'v_tractor' ? 1.4 : 2.6 + Math.random() * 1.2) * (urgence ? 1.6 : 1), x: 0, z: 0, ry: 0, urgence, gare };
    [au.x, au.z] = this.cible(au); this.autos.push(au);
  }
  private voisin([i, j]: [number, number], d: [number, number] | null): [number, number] {
    const l: [number, number][] = ([[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as [number, number][]).filter(([x, y]) => x >= 0 && x < 4 && y >= 0 && y < 4 && !(d && d[0] === x && d[1] === y));
    return l[Math.floor(Math.random() * l.length)];
  }
  private cible(a: Auto): [number, number] {
    const g = this.grille, ax = g[a.a[0]], az = g[a.a[1]], bx = g[a.b[0]], bz = g[a.b[1]], L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    return [ax + dx * L * a.t - dz * 0.5, az + dz * L * a.t + dx * 0.5];
  }
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);
  avancer(dt: number, nuit: number, T: number) {
    for (const a of this.autos) {
      if (a.gare) { a.x = a.gare.x; a.z = a.gare.z; a.ry = a.gare.ry; }
      else {
        // Freine si une autre voiture est juste devant.
        const fx = Math.sin(a.ry), fz = Math.cos(a.ry); let libre = true;
        for (const o of this.autos) { if (o === a || o.gare) continue; const ex = o.x - a.x, ez = o.z - a.z, av = ex * fx + ez * fz; if (av > 0.1 && av < 1.9 && Math.abs(ex * fz - ez * fx) < 0.42 && Math.cos(o.ry - a.ry) > 0.3) { libre = false; break; } }
        a.v += ((libre ? a.vmax : 0) - a.v) * Math.min(1, dt * 3);
        a.t += a.v * dt / 12;
        if (a.t >= 1) { const de = a.a; a.a = a.b; a.b = this.voisin(a.a, de); a.t = 0.04; }
        const [tx, tz] = this.cible(a), k = 1 - Math.exp(-dt * 5), ox = a.x, oz = a.z;
        a.x += (tx - a.x) * k; a.z += (tz - a.z) * k;
        if (Math.hypot(a.x - ox, a.z - oz) > 0.002) { const r = Math.atan2(a.x - ox, a.z - oz); let d = r - a.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); a.ry += d * Math.min(1, dt * 9); }
      }
      this.q.setFromAxisAngle(this.up, a.ry);
      this.res[a.pf].poser(a.slot, this.m.compose(this.p.set(a.x, 0.04, a.z), this.q, this.s));
      if (a.urgence) { const b = Math.sin(T * 14 + a.slot) > 0; this.fx.halo(a.x, 0.75, a.z, 1.9 + nuit, b ? [1, 0.12, 0.1] : [0.15, 0.35, 1], 0.75, 0.06); }
      else if (nuit > 0.4 && Math.random() < dt * 24) this.fx.halo(a.x + Math.sin(a.ry) * 0.75, 0.22, a.z + Math.cos(a.ry) * 0.75, 0.8, [1, 0.85, 0.55], 0.3, 0.09);
    }
  }
}
