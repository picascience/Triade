import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../simulation/rng';

/*
 * Chaque « préfab » est une seule géométrie fusionnée (couleurs par sommet), dessinée en InstancedMesh
 * avec un matériau unique : toute la ville tient en quelques dizaines d'appels de dessin.
 *
 * Attribut `glow` par sommet :
 *   0 = normal · 1.x = fenêtre (x = hasard) · 2 = lampe (la nuit) · 3 = toujours lumineux · -1 = feuillage
 */
const URLS = import.meta.glob('../assets/modeles/*/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

type Palette = Record<string, string>;
const PAL: Record<string, Palette> = {
  ancienne: {
    wood: '#b07a4d', woodDark: '#805436', stone: '#d9d0bd', stoneDark: '#aca392', hay: '#e2bd68', water: '#4fb6da',
    foliage: '#4f9a52', roof: '#b8553c', roofLight: '#cb6a4c', roofRed: '#96413a', roofRedLight: '#b0524a', _defaultMat: '#e9e2d2',
  },
  nature: {
    leafsGreen: '#6bb04e', leafsDark: '#3f8a52', leafsFall: '#d98a3a', wood: '#9a6a45', woodBark: '#86603f', woodBarkDark: '#6d4c33', woodBirch: '#e8dfcf',
    woodDark: '#7d5639', woodInner: '#d9b98c', grass: '#79b551', corn: '#f5d56a', dirt: '#9a6c48', dirtDark: '#7c5639', stone: '#b3b5ae', stoneDark: '#8e918b',
    colorRed: '#e05a4e', colorYellow: '#f2c14b', colorPurple: '#9a82e0', colorWhite: '#ffffff', colorTan: '#d8a877', _defaultMat: '#ffffff',
  },
  voitures: {
    plastic: '#3a3d42', window: '#26323d', carTire: '#22242a', _defaultMat: '#cfd3d8', paintWhite: '#e9ecf2', paintRed: '#d8433f', paintGreen: '#3f9f6b',
    paintYellow: '#eeb53a', paintBlue: '#4b63c4', lightFront: '#fff3cf', lightBack: '#ff3b2a', lightBlue: '#4aa8ff',
  },
};
const LUEUR: Record<string, number> = { lightFront: 2, lightBack: 2, leafsGreen: -1, leafsDark: -1, leafsFall: -1, foliage: -1, grass: -1 };

const brutes = new Map<string, { geo: THREE.BufferGeometry; mat: string }[]>();

export async function chargerModeles(progres: (p: number) => void) {
  const l = new GLTFLoader(), noms = Object.keys(URLS); let n = 0;
  await Promise.all(noms.map(async chemin => {
    const [, kit, nom] = /\/([^/]+)\/([^/]+)\.glb$/.exec(chemin)!;
    const g = await l.loadAsync(URLS[chemin]);
    g.scene.updateMatrixWorld(true);
    const parts: { geo: THREE.BufferGeometry; mat: string }[] = [];
    g.scene.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      let geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      if (geo.index) geo = geo.toNonIndexed();
      for (const a of Object.keys(geo.attributes)) if (a !== 'position' && a !== 'normal') geo.deleteAttribute(a);
      // Positions parfois quantifiées : on repasse tout en flottants.
      for (const a of ['position', 'normal']) {
        const s = geo.getAttribute(a), f = new Float32Array(s.count * 3);
        for (let i = 0; i < s.count; i++) { f[i * 3] = s.getX(i); f[i * 3 + 1] = s.getY(i); f[i * 3 + 2] = s.getZ(i); }
        geo.setAttribute(a, new THREE.BufferAttribute(f, 3));
      }
      parts.push({ geo, mat: (m.material as THREE.Material).name });
    });
    brutes.set(`${kit}/${nom}`, parts);
    progres(++n / noms.length);
  }));
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmpM = new THREE.Matrix4();

/** Assemble un préfab à partir de pièces Kenney et de formes simples. */
export class Plan {
  private g: THREE.BufferGeometry[] = [];
  private r: () => number;
  constructor(seed = 1) { this.r = rng(seed * 7919); }

  private pousser(geo: THREE.BufferGeometry, couleur: THREE.Color, glow: number) {
    if (geo.index) geo = geo.toNonIndexed();
    geo.deleteAttribute('uv');
    const n = geo.attributes.position.count, c = new Float32Array(n * 3), w = new Float32Array(n).fill(glow);
    for (let i = 0; i < n; i++) couleur.toArray(c, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    geo.setAttribute('glow', new THREE.BufferAttribute(w, 1));
    this.g.push(geo); return this;
  }
  piece(nom: string, p: { x?: number; y?: number; z?: number; ry?: number; rx?: number; rz?: number; s?: number; pal?: Palette } = {}) {
    const parts = brutes.get(nom); if (!parts) throw new Error('Modèle absent : ' + nom);
    const kit = nom.split('/')[0], s = p.s ?? 1;
    tmpM.compose(V(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ')), V(s, s, s));
    for (const { geo, mat } of parts)
      this.pousser(geo.clone().applyMatrix4(tmpM), new THREE.Color(p.pal?.[mat] ?? PAL[kit][mat] ?? '#cccccc'), LUEUR[mat] ?? 0);
    return this;
  }
  geo(geo: THREE.BufferGeometry, couleur: string, x = 0, y = 0, z = 0, ry = 0, glow = 0, rx = 0, rz = 0) {
    tmpM.compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1));
    return this.pousser(geo.applyMatrix4(tmpM), new THREE.Color(couleur), glow);
  }
  /** Boîte posée sur y (et non centrée). */
  boite(w: number, h: number, d: number, couleur: string, x = 0, y = 0, z = 0, glow = 0, ry = 0) {
    return this.geo(new THREE.BoxGeometry(w, h, d), couleur, x, y + h / 2, z, ry, glow);
  }
  cyl(rh: number, rb: number, h: number, couleur: string, x = 0, y = 0, z = 0, seg = 8, glow = 0) {
    return this.geo(plat(new THREE.CylinderGeometry(rh, rb, h, seg)), couleur, x, y + h / 2, z, 0, glow);
  }
  /** Toit à deux pans, faîtage le long de x. */
  toit(w: number, d: number, h: number, couleur: string, x = 0, y = 0, z = 0, ry = 0, pignon = '#d9d0bd', deb = 0.14) {
    const W = w / 2 + deb, D = d / 2 + deb, b = -deb * (h / (d / 2)), e = 0.07;
    const pan = (s: number) => { // un pan épais
      const a = [-W, b, s * D], c = [W, b, s * D], t1 = [-W, h, 0], t2 = [W, h, 0];
      const up = (p: number[]) => [p[0], p[1] + e, p[2]];
      const q = (A: number[], B: number[], C: number[], E: number[]) => s > 0 ? [A, B, C, A, C, E] : [A, C, B, A, E, C];
      return [...q(up(a), up(c), up(t2), up(t1)), ...q(c, a, t1, t2), ...q(a, c, up(c), up(a)), ...q(c, t2, up(t2), up(c)), ...q(t1, a, up(a), up(t1))];
    };
    const tris = (p: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); g.computeVertexNormals(); return g; };
    this.geo(tris([...pan(1), ...pan(-1)]), couleur, x, y, z, ry);
    const w2 = w / 2 - 0.02, d2 = d / 2;
    return this.geo(tris([[w2, 0, d2], [w2, 0, -d2], [w2, h, 0], [-w2, 0, -d2], [-w2, 0, d2], [-w2, h, 0]]), pignon, x, y, z, ry);
  }
  /** Toit en pyramide à 4 pans. */
  pyramide(w: number, d: number, h: number, couleur: string, x = 0, y = 0, z = 0) {
    const g = plat(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4)); g.rotateY(Math.PI / 4); g.scale(w, h, d);
    return this.geo(g, couleur, x, y + h / 2, z);
  }
  /** Fenêtre : petit panneau lumineux la nuit. `ry` = orientation de la face (0 = +z). */
  fenetre(w: number, h: number, x: number, y: number, z: number, ry = 0, couleur = '#4b6b86') {
    return this.geo(new THREE.PlaneGeometry(w, h), couleur, x + Math.sin(ry) * 0.016, y, z + Math.cos(ry) * 0.016, ry, 1.02 + this.r() * 0.93);
  }
  hasard() { return this.r(); }
  finir() {
    const m = mergeGeometries(this.g)!; m.computeBoundingSphere(); this.g = []; return m;
  }
}
function plat(g: THREE.BufferGeometry) { const n = g.toNonIndexed(); n.computeVertexNormals(); return n; }

// ───────────────────────────── BÂTIMENTS ─────────────────────────────

/** Les 4 orientations d'un mur Kenney (posé sur le bord -x de sa case). */
const COTES = [{ dx: 0, dz: 1, r: Math.PI / 2, f: 0 }, { dx: 1, dz: 0, r: Math.PI, f: Math.PI / 2 }, { dx: 0, dz: -1, r: -Math.PI / 2, f: Math.PI }, { dx: -1, dz: 0, r: 0, f: -Math.PI / 2 }];

function maison(seed: number, w: number, d: number, etages: number, style: 'bois' | 'pierre' | 'mixte', toit: string) {
  const p = new Plan(seed), a = 'ancienne/';
  const enduit = ['#e4d8c0', '#e8cfae', '#dcd9cf', '#e6c9b4'][seed % 4];
  p.boite(w + 0.16, 0.08, d + 0.16, '#a39a8a');
  for (let f = 0; f < etages; f++) {
    const bois = style === 'bois' || (style === 'mixte' && f > 0), w0 = bois ? 'wallWood' : 'wall';
    const pal = { stone: enduit, _defaultMat: enduit };
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
      const cx = i - (w - 1) / 2, cz = j - (d - 1) / 2;
      for (const c of COTES) {
        if ((c.dx === 1 && i < w - 1) || (c.dx === -1 && i > 0) || (c.dz === 1 && j < d - 1) || (c.dz === -1 && j > 0)) continue;
        const porte = f === 0 && c.dz === 1 && i === 0;
        const fen = !porte && p.hasard() < 0.78;
        const nom = porte ? w0 + 'Door' : fen ? w0 + (p.hasard() < 0.5 ? 'WindowShutters' : 'WindowGlass') : w0;
        p.piece(a + nom, { x: cx, y: f + 0.06, z: cz, ry: c.r, pal });
        if (fen) p.fenetre(0.36, 0.46, cx + c.dx * 0.43, f + 0.56, cz + c.dz * 0.43, c.f);
        if (porte) p.fenetre(0.42, 0.7, cx + c.dx * 0.42, f + 0.4, cz + c.dz * 0.42, c.f, '#5a3b25');
      }
    }
  }
  const y = etages + 0.06;
  if (w === d) p.pyramide(w + 0.35, d + 0.35, 0.95, toit, 0, y, 0);
  else p.toit(w, d, 0.75, toit, 0, y, 0, 0, style === 'bois' ? '#a8744a' : enduit);
  p.piece(a + 'chimney', { x: w / 2 - 0.45, y: y + 0.1, z: -d / 4, s: 0.8 });
  return p.finir();
}

interface OptImm { seed: number; w: number; d: number; n: number; mur: string; bande?: string; style: 'fenetres' | 'bandes' | 'verre'; recul?: number; antenne?: boolean; jardin?: boolean }
const HE = 0.66; // hauteur d'étage
function facades(p: Plan, w: number, d: number, n: number, y0: number, o: OptImm) {
  for (const c of COTES) {
    const L = c.dz ? w : d, off = (c.dz ? d : w) / 2 + 0.012;
    const nb = Math.max(2, Math.floor(L / (o.style === 'verre' ? 0.55 : 0.5))), pas = (L - 0.16) / nb;
    for (let f = 0; f < n; f++) for (let k = 0; k < nb; k++) {
      const u = -L / 2 + 0.08 + pas * (k + 0.5);
      const fw = o.style === 'fenetres' ? pas * 0.56 : pas * 0.94, fh = o.style === 'verre' ? HE * 0.86 : o.style === 'bandes' ? HE * 0.5 : HE * 0.58;
      p.fenetre(fw, fh, c.dz ? u : c.dx * off, y0 + f * HE + HE * 0.52, c.dz ? c.dz * off : u, c.f, o.style === 'verre' ? (o.seed % 2 ? '#86aec9' : '#6f9ab8') : '#5b7c96');
    }
  }
}
function immeuble(o: OptImm) {
  const p = new Plan(o.seed), { w, d } = o, bande = o.bande ?? '#f0ebe0';
  p.boite(w + 0.5, 0.06, d + 0.5, '#b9b6ae');
  // Rez-de-chaussée commerçant
  p.boite(w + 0.06, 0.72, d + 0.06, '#5b5750', 0, 0.06);
  for (const c of COTES) {
    const L = c.dz ? w : d, off = (c.dz ? d : w) / 2 + 0.05;
    p.fenetre(L * 0.8, 0.44, c.dx * off, 0.38, c.dz * off, c.f, '#7c98a8');
    const aw = ['#d8573f', '#3f8f78', '#e0a53a', '#4a6bb0'][(o.seed + c.dx + 1) % 4];
    if (o.style !== 'verre') p.geo(new THREE.BoxGeometry(L * 0.84, 0.05, 0.26), aw, c.dx * (off + 0.1), 0.68, c.dz * (off + 0.1), c.f, 0, 0.35);
  }
  let y = 0.78;
  const bloc = (W: number, D: number, n: number) => {
    p.boite(W, n * HE, D, o.mur, 0, y);
    facades(p, W, D, n, y, o);
    if (o.style === 'fenetres') for (let f = 1; f < n; f += 2) p.boite(W + 0.05, 0.05, D + 0.05, bande, 0, y + f * HE - 0.03);
    y += n * HE;
    p.boite(W + 0.1, 0.1, D + 0.1, bande, 0, y); y += 0.1;
  };
  const bas = o.recul ? Math.round(o.n * 0.55) : o.n;
  bloc(w, d, bas);
  if (o.recul) bloc(w - o.recul, d - o.recul, o.n - bas);
  const W = w - (o.recul ?? 0), D = d - (o.recul ?? 0);
  if (o.jardin) {
    p.boite(W * 0.9, 0.06, D * 0.9, '#6da34f', 0, y);
    for (let i = 0; i < 4; i++) p.piece('nature/plant_bushLarge', { x: (p.hasard() - 0.5) * W * 0.6, y: y + 0.1, z: (p.hasard() - 0.5) * D * 0.6, s: 1.4 });
  } else {
    p.boite(0.5, 0.3, 0.4, '#9aa0a3', W * 0.18, y, -D * 0.15); p.boite(0.3, 0.22, 0.3, '#b7bcbe', -W * 0.22, y, D * 0.18);
    p.cyl(0.16, 0.16, 0.34, '#8d6f52', -W * 0.2, y, -D * 0.22);
  }
  if (o.antenne) { p.cyl(0.02, 0.06, 1.7, '#8b9298', 0, y, 0, 5); p.boite(0.12, 0.12, 0.12, '#ff3222', 0, y + 1.7, 0, 3); }
  return p.finir();
}

// ───────────────────────────── BÂTIMENTS DE LOIS ─────────────────────────────

const B = {
  agora() { // hémicycle à ciel ouvert : gradins + colonnes
    const p = new Plan(5);
    for (let k = 0; k < 4; k++) p.geo(plat(new THREE.CylinderGeometry(1.35 - k * 0.22, 1.35 - k * 0.22, 0.16, 20, 1, false, 0, Math.PI)), ['#e8dfca', '#dcd2ba'][k % 2], 0, 0.08 + (3 - k) * 0.16, 0, Math.PI / 2 * 2);
    p.cyl(1.42, 1.42, 0.08, '#cfc5ae', 0, 0, 0, 24);
    for (let i = 0; i < 7; i++) { const a = Math.PI * (0.06 + i / 6 * 0.88); p.cyl(0.07, 0.08, 1.15, '#f3ecdc', Math.cos(a) * 1.28, 0.1, Math.sin(a) * 1.28, 8); p.boite(0.2, 0.07, 0.2, '#ffd9a0', Math.cos(a) * 1.28, 1.25, Math.sin(a) * 1.28, 2); }
    p.boite(0.5, 0.45, 0.3, '#ff8a00', 0, 0.08, -0.15, 3);
    return p.finir();
  },
  ecole() {
    const p = new Plan(6), d = 1.3;
    p.boite(2.5, 0.06, 2.4, '#c9b795'); p.boite(2.3, 1.5, d, '#e8b96a', 0, 0.06, -0.45);
    for (let f = 0; f < 2; f++) for (let i = 0; i < 5; i++) { const x = -0.88 + i * 0.44; if (!(f === 0 && i === 2)) p.fenetre(0.28, 0.36, x, 0.46 + f * 0.68, 0.21, 0); p.fenetre(0.28, 0.36, x, 0.46 + f * 0.68, -1.11, Math.PI); }
    p.boite(0.4, 0.6, 0.06, '#7a4a2c', 0, 0.06, 0.2);
    p.toit(2.3, d, 0.55, '#a8473a', 0, 1.56, -0.45, 0, '#e8b96a');
    p.boite(0.42, 0.9, 0.42, '#f3ead6', 0, 1.8, -0.45); p.pyramide(0.6, 0.6, 0.4, '#a8473a', 0, 2.7, -0.45);
    p.fenetre(0.26, 0.26, 0, 2.4, -0.225, 0, '#fff0c0');
    p.boite(1.6, 0.02, 0.7, '#c26a4c', 0, 0.06, 0.72);
    for (const x of [-1, 1]) p.piece('nature/tree_default', { x, z: 0.8, y: 0.1, s: 0.7 });
    return p.finir();
  },
  hopital() {
    const p = new Plan(7);
    p.boite(2.6, 0.06, 2.5, '#c8ccce'); p.boite(2.2, 2.2, 1.1, '#f2f5f7', 0, 0.06, -0.5); p.boite(1.1, 1.2, 1.1, '#e6ebee', -0.45, 0.06, 0.5);
    for (let f = 0; f < 3; f++) for (let i = 0; i < 5; i++) { const x = -0.85 + i * 0.43; if (f || x > 0.2) p.fenetre(0.28, 0.34, x, 0.5 + f * 0.66, 0.062, 0); p.fenetre(0.28, 0.34, x, 0.5 + f * 0.66, -1.062, Math.PI); }
    p.fenetre(0.8, 0.5, -0.45, 0.45, 1.062, 0, '#7fb6c9');
    // enseigne : un « H » lumineux
    for (const x of [-0.16, 0.16]) p.boite(0.1, 0.5, 0.06, '#2f8cff', x, 2.4, -0.3, 3);
    p.boite(0.3, 0.1, 0.06, '#2f8cff', 0, 2.6, -0.3, 3);
    p.cyl(0.5, 0.5, 0.05, '#7d8890', 0.5, 2.26, -0.6, 16);
    return p.finir();
  },
  usine() {
    const p = new Plan(8);
    p.boite(2.8, 0.05, 2.6, '#8c857c'); p.boite(2.4, 1.1, 1.5, '#8d5f4c', 0, 0.05, 0.3);
    for (let i = 0; i < 4; i++) { p.geo(plat(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 3)), '#5a5f66', -0.9 + i * 0.6, 1.25, 0.3, 0, 0, Math.PI / 2, 0); p.fenetre(0.34, 0.4, -0.9 + i * 0.6, 0.6, 1.07, 0, '#8a7a50'); }
    for (const [x, h] of [[-0.8, 3.1], [0, 2.6], [0.8, 3.4]]) { p.cyl(0.17, 0.25, h, '#a56b57', x, 0.05, -0.8, 10); p.cyl(0.19, 0.19, 0.22, '#e7e0d4', x, h - 0.5, -0.8, 10); p.boite(0.1, 0.1, 0.1, '#ff3222', x, h + 0.05, -0.8, 3); }
    p.cyl(0.35, 0.35, 0.9, '#b8bec2', 1.15, 0.05, -0.1, 12);
    return p.finir();
  },
  serveurs() {
    const p = new Plan(9);
    p.boite(2.7, 0.06, 2.6, '#70777d');
    for (const z of [-0.75, 0, 0.75]) {
      p.boite(2.3, 1.15, 0.56, '#20272e', 0, 0.06, z);
      for (let i = 0; i < 9; i++) { const x = -1 + i * 0.25; for (const s of [1, -1]) p.geo(new THREE.BoxGeometry(0.05, 0.5 + p.hasard() * 0.3, 0.02), p.hasard() < 0.7 ? '#39ff14' : '#ff8a00', x, 0.65, z + s * 0.285, 0, 3); }
      for (let i = 0; i < 3; i++) p.cyl(0.18, 0.18, 0.12, '#9aa4ab', -0.7 + i * 0.7, 1.2, z, 10);
    }
    return p.finir();
  },
  caserne() {
    const p = new Plan(10);
    p.boite(2.7, 0.05, 2.6, '#6f7276');
    for (const [x, z, w, d] of [[0, 1.2, 2.5, 0.12], [0, -1.2, 2.5, 0.12], [1.2, 0, 0.12, 2.5], [-1.2, 0, 0.12, 2.5]]) p.boite(w, 0.7, d, '#7e858b', x, 0.05, z);
    p.boite(1.5, 1, 1, '#5a6672', 0, 0.05, -0.4); for (let i = 0; i < 4; i++) p.fenetre(0.22, 0.2, -0.5 + i * 0.33, 0.65, 0.11, 0);
    for (const [x, z] of [[1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]]) { p.cyl(0.14, 0.2, 1.9, '#68727b', x, 0.05, z, 6); p.boite(0.5, 0.34, 0.5, '#4a535b', x, 1.9, z); p.boite(0.52, 0.1, 0.52, '#ffe9b0', x, 2.02, z, 2); }
    return p.finir();
  },
  tribunal() {
    const p = new Plan(11);
    for (let k = 0; k < 3; k++) p.boite(2.6 - k * 0.2, 0.12, 2.4 - k * 0.2, '#d8d2c4', 0, k * 0.12);
    p.boite(2, 1.3, 1.5, '#e9e4d8', 0, 0.36, -0.2);
    for (let i = 0; i < 6; i++) p.cyl(0.09, 0.1, 1.3, '#f5f1e8', -0.95 + i * 0.38, 0.36, 0.85, 8);
    p.boite(2.3, 0.16, 2.3, '#dcd6c8', 0, 1.66, 0); p.toit(2.3, 2.2, 0.55, '#cfc8b8', 0, 1.82, 0, Math.PI / 2, '#e9e4d8', 0.05);
    p.geo(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 6), '#ff8a00', 0, 2.05, 1.14, 0, 3, Math.PI / 2);
    for (let i = 0; i < 3; i++) p.fenetre(0.4, 0.8, -0.6 + i * 0.6, 0.85, 0.56, 0, '#50606c');
    return p.finir();
  },
  chantier() {
    const p = new Plan(12);
    p.boite(2.6, 0.04, 2.6, '#a08a68');
    for (let f = 0; f < 4; f++) { p.boite(1.5, 0.08, 1.5, '#b4b1aa', -0.3, 0.04 + f * 0.7, -0.2); if (f < 3) for (const [x, z] of [[-1, -0.9], [0.4, -0.9], [-1, 0.5], [0.4, 0.5]]) p.boite(0.1, 0.66, 0.1, '#9c9a94', x, 0.1 + f * 0.7, z); }
    p.boite(0.16, 4.6, 0.16, '#f0b52e', 1, 0, 0.9); p.boite(3.2, 0.14, 0.14, '#f0b52e', 0.2, 4.4, 0.9); p.boite(0.4, 0.34, 0.3, '#6a6f74', 1.55, 4.1, 0.9); p.boite(0.3, 0.3, 0.3, '#e8e2d0', 1, 4, 0.7);
    p.boite(0.02, 1.6, 0.02, '#444', -1.1, 2.8, 0.9); p.boite(0.4, 0.14, 0.14, '#b55f3c', -1.1, 2.7, 0.9); p.boite(0.12, 0.12, 0.12, '#ff3222', 1, 4.6, 0.9, 3);
    p.piece('nature/log_stack', { x: 0.7, z: -0.8, y: 0.06, s: 1.2 });
    return p.finir();
  },
  solaire() {
    const p = new Plan(13); p.boite(2.6, 0.03, 2.6, '#7da253');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const x = -0.8 + i * 0.8, z = -0.8 + j * 0.8; p.boite(0.05, 0.3, 0.05, '#888', x, 0, z); p.geo(new THREE.BoxGeometry(0.7, 0.04, 0.48), '#23457a', x, 0.34, z, 0, 0, 0.5); p.geo(new THREE.BoxGeometry(0.72, 0.03, 0.5), '#c8d0d6', x, 0.325, z, 0, 0, 0.5); }
    return p.finir();
  },
  eolienne() { const p = new Plan(14); p.cyl(0.07, 0.16, 5, '#f2f4f5', 0, 0, 0, 10); p.boite(0.24, 0.24, 0.5, '#e4e8ea', 0, 4.9, 0.1); return p.finir(); },
  pales() { const p = new Plan(15); for (let i = 0; i < 3; i++) { const g = new THREE.BoxGeometry(0.16, 2, 0.05); g.translate(0, 1.05, 0); g.rotateZ(i * Math.PI * 2 / 3); p.geo(g, '#ffffff'); } p.geo(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), '#dfe4e6', 0, 0, 0, 0, 0, Math.PI / 2); return p.finir(); },
  moulin() {
    const p = new Plan(16); p.cyl(0.62, 0.95, 2.5, '#e6dcc6', 0, 0, 0, 10); p.geo(plat(new THREE.ConeGeometry(0.85, 0.9, 10)), '#9c4a38', 0, 2.95, 0);
    p.boite(0.4, 0.7, 0.1, '#7a4d30', 0, 0, 0.88); p.fenetre(0.26, 0.3, 0, 1.6, 0.76, 0); p.boite(0.14, 0.14, 0.5, '#7a4d30', 0, 2.2, 0.75); return p.finir();
  },
  ailes() { return new Plan(17).piece('ancienne/windmill', { ry: Math.PI / 2, s: 1.15 }).finir(); },
  camera() { // mât de vidéosurveillance
    const p = new Plan(18); p.cyl(0.035, 0.06, 2.3, '#3a4046', 0, 0, 0, 6); p.boite(0.9, 0.05, 0.05, '#3a4046', 0, 2.25, 0);
    for (const x of [-0.45, 0.45]) { p.geo(new THREE.BoxGeometry(0.22, 0.17, 0.4), '#e6eaee', x, 2.2, 0.05, x > 0 ? 0.6 : -0.6, 0, 0.25); p.boite(0.1, 0.1, 0.1, '#ff2418', x * 1.28, 2.06, 0.22, 3); } return p.finir();
  },
  ecran() { // panneau géant
    const p = new Plan(19); for (const x of [-0.7, 0.7]) p.cyl(0.06, 0.08, 2.1, '#333a40', x, 0, 0, 6); p.boite(2.3, 1.35, 0.16, '#14181c', 0, 1.7, 0);
    for (const s of [1, -1]) { p.boite(2.1, 1.15, 0.02, '#0b2a3a', 0, 1.8, s * 0.09, 3); for (let i = 0; i < 6; i++) p.boite(0.22, 0.2 + p.hasard() * 0.7, 0.02, i % 3 ? '#ff8a00' : '#39ff14', -0.82 + i * 0.33, 1.9, s * 0.1, 3); } return p.finir();
  },
};

export type NomPrefab = string;
export function fabriquer(): Record<string, THREE.BufferGeometry> {
  const g: Record<string, THREE.BufferGeometry> = {};
  const un = (nom: string, s: number, y = 0.05 * s) => new Plan(1).piece(nom, { s, y }).finir();
  // Ère 1 : bois — Ère 2 : pierre
  g.m0 = maison(1, 2, 1, 1, 'bois', '#8c6239'); g.m1 = maison(2, 1, 1, 1, 'bois', '#b8553c'); g.m2 = maison(3, 2, 1, 1, 'pierre', '#b8553c');
  g.m3 = maison(4, 2, 1, 2, 'mixte', '#a04a3c'); g.m4 = maison(5, 2, 2, 2, 'pierre', '#4f7f74'); g.m5 = maison(6, 2, 1, 2, 'pierre', '#8a4a5a'); g.m6 = maison(7, 1, 1, 2, 'mixte', '#b8653c');
  // Ère 3
  g.i0 = immeuble({ seed: 1, w: 2, d: 1.8, n: 3, mur: '#c9805e', style: 'fenetres' });
  g.i1 = immeuble({ seed: 2, w: 2.1, d: 2, n: 4, mur: '#e0cba4', style: 'fenetres', bande: '#b89f76' });
  g.i2 = immeuble({ seed: 3, w: 2.2, d: 1.8, n: 5, mur: '#b7c4cc', style: 'bandes', jardin: true });
  g.i3 = immeuble({ seed: 4, w: 1.8, d: 1.8, n: 4, mur: '#a9604f', style: 'fenetres', bande: '#e8dcc6' });
  g.i4 = immeuble({ seed: 5, w: 2.2, d: 2.2, n: 3, mur: '#e8e2d4', style: 'bandes', jardin: true });
  // Ère 4
  g.t0 = immeuble({ seed: 6, w: 2.2, d: 2.2, n: 11, mur: '#42586b', style: 'verre', recul: 0.5, antenne: true, bande: '#d6dde2' });
  g.t1 = immeuble({ seed: 7, w: 2, d: 2.2, n: 9, mur: '#d9d4c8', style: 'bandes', recul: 0.4 });
  g.t2 = immeuble({ seed: 8, w: 1.9, d: 1.9, n: 14, mur: '#34495c', style: 'verre', antenne: true, bande: '#8fa6b5' });
  g.t3 = immeuble({ seed: 9, w: 2.2, d: 2, n: 8, mur: '#bf8a6a', style: 'fenetres', recul: 0.5, jardin: true });
  g.t4 = immeuble({ seed: 10, w: 2.1, d: 2.1, n: 12, mur: '#59707c', style: 'verre', recul: 0.7, bande: '#e2b25e' });
  for (const [k, f] of Object.entries(B)) g[k] = f();

  // Nature
  g.a0 = un('nature/tree_default', 1.5); g.a1 = un('nature/tree_oak', 1.6); g.a2 = un('nature/tree_fat', 1.5); g.a3 = un('nature/tree_detailed', 1.5);
  g.a4 = un('nature/tree_pineRoundA', 1.6); g.a5 = un('nature/tree_pineTallA', 1.7); g.a6 = un('nature/tree_pineDefaultB', 1.5); g.a7 = un('nature/tree_thin', 1.4);
  g.buisson = un('nature/plant_bushDetailed', 1.7); g.herbe = un('nature/grass_large', 2); g.souche = un('nature/stump_round', 1.2);
  g.f0 = un('nature/flower_redA', 2); g.f1 = un('nature/flower_yellowA', 2); g.f2 = un('nature/flower_purpleA', 2);
  g.r0 = un('ancienne/rockLarge', 1, 0); g.r1 = un('ancienne/rockWide', 1, 0); g.r2 = un('nature/rock_largeA', 3); g.r3 = un('nature/rock_largeC', 2.6);

  const champ = (seed: number, culture: string, s: number, nx = 5, nz = 6) => {
    const p = new Plan(seed); p.boite(2.7, 0.05, 2.7, '#a67c52');
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) p.piece(culture, { x: -1.08 + i * 2.16 / (nx - 1), z: -1.15 + j * 2.3 / (nz - 1), y: 0.08, s: s * (0.85 + p.hasard() * 0.3), ry: p.hasard() * 6 });
    return p.finir();
  };
  g.c0 = (() => { // blé : épis en petits cônes, bien moins lourds que le modèle d'origine
    const p = new Plan(31); p.boite(2.7, 0.05, 2.7, '#a67c52');
    for (let i = 0; i < 11; i++) for (let j = 0; j < 14; j++) { const h = 0.42 + p.hasard() * 0.22; p.geo(plat(new THREE.ConeGeometry(0.085, h, 3, 1, true)), ['#e0b64f', '#d3a441', '#ecc869'][Math.floor(p.hasard() * 3)], -1.2 + i * 0.24 + p.hasard() * 0.05, 0.04 + h / 2, -1.23 + j * 0.19, p.hasard() * 6, -1, (p.hasard() - 0.5) * 0.35, (p.hasard() - 0.5) * 0.35); }
    return p.finir();
  })();
  g.c1 = champ(32, 'nature/crops_leafsStageB', 1); g.c2 = champ(33, 'nature/crops_cornStageC', 0.7, 4, 5);

  const parc = (() => {
    const p = new Plan(41); p.boite(2.8, 0.05, 2.8, '#79b551'); p.cyl(0.62, 0.62, 0.04, '#d8ccb0', 0.3, 0.05, 0.2, 14); p.cyl(0.5, 0.5, 0.05, '#4fb6da', 0.3, 0.06, 0.2, 14);
    const l = ['tree_default', 'tree_oak', 'tree_detailed', 'tree_fat'];
    for (const [i, [x, z]] of [[-0.95, -0.95], [0.95, -0.9], [-1, 0.5], [0.9, 1.05], [-0.2, -1]].entries()) p.piece('nature/' + l[i % 4], { x, z, y: 0.12, s: 1.1 + p.hasard() * 0.4, ry: i });
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; p.piece('nature/flower_' + ['redA', 'yellowA', 'purpleA'][i % 3], { x: 0.3 + Math.cos(a) * 0.8, z: 0.2 + Math.sin(a) * 0.8, y: 0.12, s: 1.3 }); }
    return p.finir();
  })();
  g.parc = parc;

  // Place et mobilier
  g.fontaine = new Plan(1).piece('ancienne/fountainRoundDetail', { s: 0.8 }).finir();
  g.etalR = un('ancienne/stallRed', 0.85, 0); g.etalV = un('ancienne/stallGreen', 0.85, 0);
  g.charrette = un('ancienne/cartHigh', 0.8, 0); g.barriere = un('ancienne/fence', 1, 0);
  g.lanterne = (() => { const p = new Plan(1).piece('ancienne/lantern', { s: 0.95, pal: { stoneDark: '#4a4e52', stone: '#5a5f64', foliage: '#3c4a44' } }); p.boite(0.13, 0.17, 0.13, '#ffd98a', 0, 1.25, 0, 2); return p.finir(); })();
  g.lampadaire = (() => { const p = new Plan(2); p.cyl(0.035, 0.05, 1.7, '#4b5258', 0, 0, 0, 6); p.boite(0.07, 0.05, 0.55, '#4b5258', 0, 1.68, 0.22); p.boite(0.14, 0.05, 0.24, '#ffe2a6', 0, 1.64, 0.42, 2); return p.finir(); })();

  // Ruines
  const ruine = (seed: number) => {
    const p = new Plan(seed); p.boite(2.3, 0.07, 2.2, '#3c3733');
    const gris = { stone: '#5b5652', stoneDark: '#45413e', wood: '#3a2c22', woodDark: '#2c211a', _defaultMat: '#5b5652' };
    for (const c of COTES) for (const o of [-0.5, 0.5]) if (p.hasard() < 0.75) p.piece('ancienne/' + (p.hasard() < 0.6 ? 'wallBroken' : 'wallWoodBroken'), { x: c.dx * 0.5 + (c.dz ? o : 0), z: c.dz * 0.5 + (c.dx ? o : 0), y: 0.04, ry: c.r, pal: gris });
    for (let i = 0; i < 12; i++) p.boite(0.15 + p.hasard() * 0.4, 0.1 + p.hasard() * 0.25, 0.15 + p.hasard() * 0.3, ['#4a4541', '#35302d', '#5d5650'][i % 3], (p.hasard() - 0.5) * 1.9, 0.05, (p.hasard() - 0.5) * 1.9, 0, p.hasard() * 3);
    return p.finir();
  };
  g.ru0 = ruine(51); g.ru1 = ruine(54);
  g.barricade = (() => {
    const p = new Plan(61), pal = { wood: '#6b4a32', woodDark: '#4f3624' };
    for (let i = 0; i < 5; i++) p.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10), '#1e2024', -1 + i * 0.5, 0.1 + p.hasard() * 0.3, (p.hasard() - 0.5) * 0.5, p.hasard(), 0, p.hasard() * 2);
    for (let i = 0; i < 4; i++) p.piece('ancienne/fenceBroken', { x: -1 + i * 0.65, z: (p.hasard() - 0.5) * 0.4, ry: p.hasard() * 0.8, rz: (p.hasard() - 0.5) * 0.6, s: 1.1, pal });
    p.boite(0.5, 0.4, 0.4, '#5f4630', -0.4, 0, 0.1, 0, 0.4); p.boite(0.4, 0.5, 0.4, '#54402c', 0.5, 0, -0.1, 0, 0.9);
    return p.finir();
  })();

  // Les modèles Kenney regardent vers -z ; le trafic roule vers +z : demi-tour.
  for (const v of ['sedan', 'taxi', 'suv', 'hatchbackSports', 'van', 'truck', 'delivery', 'police', 'firetruck', 'ambulance', 'tractor', 'garbageTruck'])
    g['v_' + v] = new Plan(1).piece('voitures/' + v, { s: 0.38, ry: Math.PI }).finir();
  return g;
}
