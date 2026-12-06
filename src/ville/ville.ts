import * as THREE from 'three';
import { fabriquer } from './modeles';
import { Monde } from './monde';
import { Particules } from './particules';
import { Reserve, U, habiller, rayonIle } from './rendu';
import { Sol } from './sol';
import { Trafic } from './trafic';
import { Triade } from './triade';
import { rng } from '../simulation/rng';
import type { Etat, Rapport, Visuel } from '../simulation/types';

export const N = 17, CASE = 3, ROUTES = [2, 6, 10, 14];
export const px = (i: number) => (i - (N - 1) / 2) * CASE;

interface Objet { prefab: string; slot: number; x: number; y: number; z: number; ry: number; s: number; t: number; delai: number; sens: 1 | -1 | 0; suie: number; suieVue: number; grand: boolean }
interface Lot { i: number; j: number; x: number; z: number; rang: number; h: number; coeur: boolean; ry: number; obj: Objet | null; deco: Objet[]; veut: string; feu: number; ruine: number; special: Visuel | null }

const VISUEL_PREFAB: Partial<Record<Visuel, string>> = { agora: 'agora', ecole: 'ecole', hopital: 'hopital', usine: 'usine', parc: 'parc', serveurs: 'serveurs', caserne: 'caserne', solaire: 'solaire', chantier: 'chantier', tribunal: 'tribunal', eolienne: 'eolienne' };
const EN_DEHORS: Visuel[] = ['usine', 'eolienne', 'solaire', 'serveurs'];

export class Ville {
  private res: Record<string, Reserve> = {}; private objets = new Set<Objet>(); private lots: Lot[] = []; private coeur: Lot[] = []; private bord: Lot[] = [];
  private arbres: { o: Objet; seuil: number }[] = []; private fixes: Objet[] = []; private mobilier: Objet[] = []; private barricades: Objet[] = [];
  private faisceaux: THREE.Mesh[] = [];
  sol: Sol; trafic: Trafic; triade: Triade; etat: Etat | null = null; intensiteFeu = 0; sirene = 0;
  /** Derniers points modifiés, pour la plongée de caméra. */
  zones: { x: number; z: number }[] = [];
  surEvenement: (quoi: 'pousse' | 'ecroule' | 'explosion' | 'verre') => void = () => {};

  constructor(private monde: Monde, private fx: Particules) {
    const geos = fabriquer();
    const cap: Record<string, number> = { herbe: 260, buisson: 160, souche: 120, lampadaire: 90, lanterne: 40, pales: 16, ailes: 4 };
    for (const [k, g] of Object.entries(geos)) {
      const c = cap[k] ?? (/^a\d/.test(k) ? 90 : /^f\d|^r\d/.test(k) ? 70 : /^v_/.test(k) ? 14 : /^[mi]\d/.test(k) ? 48 : /^ru|^c\d|parc|^t\d/.test(k) ? 40 : 18);
      const r = new Reserve(g, monde.mat, c, !/^herbe|^[fcr]\d|^buisson/.test(k)); this.res[k] = r; monde.scene.add(r.mesh);
    }
    this.sol = new Sol(monde.renderer); monde.scene.add(this.sol.mesh);
    this.triade = new Triade(fx); monde.scene.add(this.triade.groupe);
    this.trafic = new Trafic(this.res, fx);
    monde.scene.add(fx.groupe);
    for (let k = 0; k < 3; k++) {
      const g = new THREE.CylinderGeometry(0.15, 3.4, 40, 20, 1, true); g.translate(0, -20, 0);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { f: { value: 0 } },
        vertexShader: 'varying float v; varying vec3 n, e; void main(){ v = uv.y; vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix*normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
        fragmentShader: 'varying float v; varying vec3 n, e; uniform float f; void main(){ float b = pow(abs(dot(n,e)), 1.6); gl_FragColor = vec4(vec3(.8,.92,1.) * f * b * (.1 + .9 * v * v), 1.); }',
      }));
      m.frustumCulled = false; m.renderOrder = 7; this.faisceaux.push(m); monde.scene.add(m);
    }
  }

  // ───────────── Objets ─────────────
  private creer(prefab: string, x: number, z: number, o: { y?: number; ry?: number; s?: number; delai?: number; direct?: boolean; suie?: number; grand?: boolean } = {}): Objet {
    const r = this.res[prefab], slot = r.prendre(Math.abs(Math.sin(x * 12.3 + z * 7.1)) % 1);
    const ob: Objet = { prefab, slot, x, y: o.y ?? 0, z, ry: o.ry ?? 0, s: o.s ?? 1, t: o.direct ? 1 : 0, delai: o.delai ?? 0, sens: o.direct ? 0 : 1, suie: o.suie ?? 0, suieVue: 0, grand: o.grand ?? false };
    this.objets.add(ob); this.placer(ob); return ob;
  }
  private detruire(o: Objet | null, direct = false, delai = 0) {
    if (!o) return;
    if (direct) { this.res[o.prefab].rendre(o.slot); this.objets.delete(o); } else { o.sens = -1; o.delai = delai; }
  }
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  private placer(o: Objet) {
    let sx = o.s, sy = o.s, y = o.y, rz = 0;
    if (o.sens >= 0) {
      const t = o.t, c = 1.9, b = t >= 1 ? 1 : t <= 0 ? 0 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); // rebond
      sy *= Math.max(0.0001, b); sx *= t <= 0 ? 0.0001 : Math.min(1, 0.6 + t * 0.6) * (1 + Math.sin(Math.min(1, t) * Math.PI) * 0.06);
    } else { const k = 1 - o.t; y -= k * k * (o.grand ? 5 : 2) * o.s; rz = k * k * 0.22 * (o.x > 0 ? 1 : -1); sy *= 1 - k * 0.55; }
    this.e.set(0, o.ry, rz); this.q.setFromEuler(this.e);
    this.res[o.prefab].poser(o.slot, this.m.compose(this.p.set(o.x, y, o.z), this.q, this.s.set(sx, sy, sx)));
    this.res[o.prefab].mesh.boundingSphere = null;
  }

  // ───────────── Création de l'île ─────────────
  generer(seed: number, membres = 3) {
    for (const o of [...this.objets]) this.detruire(o, true);
    this.lots = []; this.arbres = []; this.fixes = []; this.mobilier = []; this.barricades = []; this.fx.vider(); this.trafic.vider(); this.etat = null; this.zones = [];
    this.triade.membres(membres); this.triade.repos();
    const r = rng(seed * 31 + 7), rues = new Set(ROUTES);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = px(i), z = px(j), d = Math.hypot(x, z);
      if (rues.has(i) || rues.has(j) || (i > 6 && i < 10 && j > 6 && j < 10)) continue;
      const coeur = i > 2 && i < 14 && j > 2 && j < 14;
      if (!coeur && d > rayonIle(Math.atan2(z, x)) * 0.9 - 4) continue;
      // La façade regarde la rue la plus proche
      const di = Math.min(...ROUTES.map(k => Math.abs(k - i))), dj = Math.min(...ROUTES.map(k => Math.abs(k - j)));
      const vi = ROUTES.reduce((a, k) => (Math.abs(k - i) < Math.abs(a - i) ? k : a)), vj = ROUTES.reduce((a, k) => (Math.abs(k - j) < Math.abs(a - j) ? k : a));
      const ry = dj <= di ? (vj > j ? 0 : Math.PI) : vi > i ? Math.PI / 2 : -Math.PI / 2;
      this.lots.push({ i, j, x, z, rang: d + r() * 7, h: r(), coeur, ry, obj: null, deco: [], veut: '', feu: 0, ruine: 0, special: null });
    }
    this.lots.sort((a, b) => a.rang - b.rang);
    this.coeur = this.lots.filter(l => l.coeur); this.bord = this.lots.filter(l => !l.coeur);
    // Forêt et rochers autour
    for (let k = 0; k < 900 && this.arbres.length < 330; k++) {
      const a = r() * 6.28, R = rayonIle(a), d = 24.5 + r() * (R * 0.925 - 24.5), x = Math.cos(a) * d, z = Math.sin(a) * d;
      const gi = Math.round(x / CASE + 8), gj = Math.round(z / CASE + 8);
      if (gi >= 2 && gi <= 14 && gj >= 2 && gj <= 14) continue;
      if (this.bord.some(l => l.i === gi && l.j === gj) && r() < 0.86) continue;
      const pin = Math.sin(a * 2 + 1) + r() * 0.8 > 0.6;
      this.arbres.push({ o: this.creer(pin ? 'a' + (4 + Math.floor(r() * 3)) : 'a' + [0, 1, 2, 3, 7][Math.floor(r() * 5)], x, z, { ry: r() * 6.28, s: 0.8 + r() * 0.55, y: -0.05, direct: true }), seuil: r() });
    }
    for (let k = 0; k < 46; k++) { const a = r() * 6.28, R = rayonIle(a) * (0.94 + r() * 0.07); this.fixes.push(this.creer('r' + Math.floor(r() * 4), Math.cos(a) * R, Math.sin(a) * R, { y: -0.75, ry: r() * 6, s: 0.5 + r() * 0.8, direct: true })); }
    for (let k = 0; k < 150; k++) { const a = r() * 6.28, d = 20 + r() * 14; this.fixes.push(this.creer(r() < 0.6 ? 'herbe' : r() < 0.5 ? 'buisson' : 'f' + Math.floor(r() * 3), Math.cos(a) * d, Math.sin(a) * d, { ry: r() * 6, s: 0.8 + r() * 0.6, direct: true })); }
    // Moulin, champs et place du village
    const mo = this.bord[Math.floor(this.bord.length * 0.35)];
    mo.special = 'parc'; mo.veut = 'moulin'; mo.obj = this.creer('moulin', mo.x, mo.z, { direct: true, ry: 0 }); this.moulin = { x: mo.x, z: mo.z };
    if (this.ailes < 0) this.ailes = this.res.ailes.prendre(0);
  }
  private moulin = { x: 0, z: 0 }; private ailes = -1; private pales: { slot: number; x: number; z: number; ry: number }[] = [];

  // ───────────── Ce que la ville doit être pour un état donné ─────────────
  private vouloir(e: Etat): Map<Lot, string> {
    const w = new Map<Lot, string>(), ere = e.ere;
    const nb = Math.round(Math.max(6, Math.min(this.coeur.length + 14, 10 + 9.5 * Math.log2(Math.max(250, e.population) / 480))));
    // Bâtiments issus des lois, dans l'ordre d'adoption
    const libresC = this.coeur.filter((_, k) => k % 3 === 1), libresB = this.bord.filter((l, k) => k % 3 === 0 && l.veut !== 'moulin');
    const vus: Record<string, number> = {};
    for (const v of e.visuels) {
      const pf = VISUEL_PREFAB[v]; if (!pf) continue;
      vus[v] = (vus[v] ?? 0) + 1; if (vus[v] > 3 && v !== 'eolienne') continue;
      for (let k = 0; k < (v === 'eolienne' ? 5 : v === 'solaire' ? 2 : v === 'parc' ? 2 : 1); k++) { const l = (EN_DEHORS.includes(v) ? libresB : libresC).shift(); if (l) { w.set(l, pf); l.special = v; } }
    }
    let k = 0;
    for (const l of [...this.coeur, ...this.bord]) {
      if (w.has(l) || l.veut === 'moulin') continue;
      const h = l.h, maisonBois = ['m0', 'm1', 'm0', 'm2'][Math.floor(h * 4)], maisonPierre = ['m2', 'm3', 'm5', 'm6', 'm4'][Math.floor(h * 5)], imm = 'i' + Math.floor(h * 5), tour = 't' + Math.floor(h * 5);
      let p = '';
      if (k < nb && (l.coeur || ere >= 2)) {
        if (ere === 1) p = maisonBois;
        else if (ere === 2) p = k < nb * 0.65 ? maisonPierre : maisonBois;
        else if (ere === 3) p = k < nb * 0.42 ? imm : maisonPierre;
        else p = k < Math.min(22, nb * 0.36) ? tour : k < nb * 0.8 && l.coeur ? imm : maisonPierre;
      } else if (l.coeur) p = ere <= 2 ? (h < 0.5 ? 'c' + Math.floor(h * 6) : h < 0.8 ? '*arbres' : '') : h < 0.45 ? 'parc' : '*arbres';
      else p = ere <= 2 ? (h < 0.62 ? 'c' + Math.floor(h * 4.8) : '') : h < 0.3 ? 'c' + Math.floor(h * 9) : '*arbres';
      w.set(l, p); k++;
    }
    return w;
  }

  /** Met la ville à jour. `direct` = sans animation (chargement). Renvoie l'ampleur du changement. */
  appliquer(e: Etat, rapport: Rapport | null, direct: boolean) {
    const avant = this.etat, veut = this.vouloir(e); this.etat = e; this.zones = [];
    let d = 0; const pas = () => (direct ? 0 : (d += 0.07));
    // Feux
    const al = rapport?.alerte, nbFeux = e.fin === 'guerre' ? 24 : al === 'guerre' ? 16 : al === 'emeutes' ? 7 : rapport?.evenement === 'incendie' ? 3 : 0;
    const bats = this.coeur.filter(l => l.obj && /^[mit]\d/.test(l.obj.prefab));
    for (const l of this.coeur) if (l.feu > 0) { l.feu = 0; if (!nbFeux || l.h < 0.5) l.ruine = 2; }
    if (nbFeux) {
      const c = [...bats].sort((a, b) => ((a.h * 7.3 + e.tour * 0.37) % 1) - ((b.h * 7.3 + e.tour * 0.37) % 1)).slice(0, nbFeux);
      for (const [n, l] of c.entries()) { l.feu = 1; l.ruine = 0; if (l.obj) l.obj.suie = 0.75; if (n < 4) this.zones.push(l); if (!direct) this.retards.push({ t: 0.4 + n * 0.28, f: () => { this.fx.explosion(l.x, 1.2, l.z); this.monde.secousse = Math.min(1.3, this.monde.secousse + 0.5); this.surEvenement(n % 2 ? 'verre' : 'explosion'); } }); }
    } else for (const l of this.coeur) if (l.ruine > 0 && avant && !direct && --l.ruine < 0) l.ruine = 0;

    const abandon = e.fin === 'effondrement' || e.fin === 'exode' ? 0.75 : Math.max(0, (30 - e.ind.prosperite) / 40);
    for (const l of this.lots) {
      if (l.veut === 'moulin') continue;
      let v = veut.get(l) ?? '';
      if (l.feu > 0) { if (l.obj) l.obj.suie = 0.75; continue; }
      if (l.ruine > 0) v = l.h < 0.5 ? 'ru0' : 'ru1';
      if (v !== l.veut) {
        const bat = /^[mit]\d|^[a-z]{4,}/.test(v) && v !== 'parc';
        const dd = pas();
        if (l.obj) { const o = l.obj; this.detruire(o, direct, dd); if (!direct && /^[mit]\d/.test(o.prefab)) this.retards.push({ t: dd, f: () => { this.fx.poussiere(l.x, 0.2, l.z, 8, 1.1); this.surEvenement('ecroule'); } }); }
        for (const o of l.deco) this.detruire(o, direct, dd); l.deco = [];
        l.obj = null; l.veut = v;
        const dn = dd + (direct ? 0 : 0.35);
        if (v === '*arbres') { const r = rng(l.i * 91 + l.j * 17); for (let k = 0; k < 3; k++) l.deco.push(this.creer(['a0', 'a1', 'a2', 'a3', 'a7'][Math.floor(r() * 5)], l.x + (r() - 0.5) * 2, l.z + (r() - 0.5) * 2, { ry: r() * 6, s: 0.8 + r() * 0.4, delai: dn, direct })); if (r() < 0.6) l.deco.push(this.creer('buisson', l.x + (r() - 0.5) * 2, l.z + (r() - 0.5) * 2, { s: 1, delai: dn, direct })); }
        else if (v) {
          const champ = /^c\d|parc|solaire/.test(v), lib = /^m\d/.test(v);
          l.obj = this.creer(v, l.x + (lib ? (l.h - 0.5) * 0.5 : 0), l.z + (lib ? ((l.h * 7) % 1 - 0.5) * 0.5 : 0), { ry: champ ? 0 : l.ry + (lib ? (l.h - 0.5) * 0.14 : 0), delai: dn, direct, s: /^m\d/.test(v) ? 1.02 : /^c\d/.test(v) ? 1 : 1.08, grand: /^t\d/.test(v) });
          if (bat && !direct) { const sp = !!l.special && VISUEL_PREFAB[l.special] === v; if (sp) this.zones.unshift(l); else this.zones.push(l); this.retards.push({ t: dn + 0.1, f: () => { this.fx.poussiere(l.x, 0.1, l.z, sp ? 14 : 5, 1.2); if (sp) this.fx.eclat(l.x, 2, l.z, [1, 0.75, 0.3], 18); this.surEvenement('pousse'); } }); }
        }
      }
      if (l.obj && /^[mit]\d/.test(l.obj.prefab)) l.obj.suie = l.h < abandon ? 0.3 : 0;
    }
    // Forêt : elle recule quand l'environnement se dégrade
    const gardes = 0.25 + 0.85 * Math.min(1, Math.max(0, (e.ind.environnement - 8) / 50)) - (e.visuels.includes('usine') ? 0.12 : 0);
    for (const [k, a] of this.arbres.entries()) {
      const vif = a.seuil < gardes, souche = a.o.prefab === 'souche';
      if (vif && souche) { const o = a.o; this.detruire(o, true); a.o = this.creer(k % 2 ? 'a0' : 'a4', o.x, o.z, { ry: o.ry, s: 1, direct, delai: 1 + (k % 20) * 0.06 }); }
      else if (!vif && !souche) { const o = a.o; this.detruire(o, direct, (k % 20) * 0.08); a.o = this.creer('souche', o.x, o.z, { direct, delai: 1.4, s: 0.9 }); }
    }
    this.meubler(e, direct);
    // Barricades : la ville coupée en deux
    const guerre = al === 'guerre' || e.fin === 'guerre';
    for (const o of this.barricades) this.detruire(o, direct); this.barricades = [];
    if (guerre || al === 'emeutes') {
      const l = guerre ? [-18, -12, -6, 0, 6, 12, 18] : [-6, 6];
      for (const [k, z] of l.entries()) for (const x of guerre ? [-18, -6, 6, 18] : [-6]) { if (k % 2 && guerre && Math.abs(x) > 10) continue; this.barricades.push(this.creer('barricade', x, z * 0.5 + (k % 2) * 2, { ry: (k % 3) * 0.2, s: 0.9, delai: 0.4 + k * 0.1, direct })); }
      for (let k = 0; k < (guerre ? 9 : 4); k++) { const v = ['v_sedan', 'v_taxi', 'v_van', 'v_suv'][k % 4], o = this.creer(v, [-6, 6, -18, 18][k % 4] + (k % 2 - 0.5), -14 + k * 3.7, { ry: k * 1.3, s: 1, delai: 0.6 + k * 0.1, direct, suie: 0.8, y: 0.35 }); o.suie = 0.8; this.renverses.add(o); this.barricades.push(o); }
    }
    // Pales des éoliennes
    for (const p of this.pales) this.res.pales.rendre(p.slot); this.pales = [];
    for (const l of this.lots) if (l.veut === 'eolienne') this.pales.push({ slot: this.res.pales.prendre(0), x: l.x, z: l.z, ry: l.ry });

    const crise = al === 'guerre' || al === 'emeutes' || e.fin === 'guerre';
    this.trafic.regler(e.fin === 'exode' || e.fin === 'effondrement' ? { ...e, population: 0 } : e, crise, this.coeur.filter(l => l.feu > 0).map(l => ({ x: l.x, z: l.z })));
    this.sirene = crise ? 1 : 0;
    U.uAllume.value = e.fin === 'exode' || e.fin === 'effondrement' ? 0.05 : Math.max(0.1, Math.min(0.58, 0.2 + Math.log10(e.population / 300) * 0.2 - abandon * 0.4));
    this.sol.dessiner(e.ere, this.coeur.filter(l => l.obj && /^[it]\d|^[a-z]{5,}/.test(l.veut)), this.coeur.filter(l => l.ruine > 0 || l.feu > 0), abandon);
    this.intensiteFeu = nbFeux / 16;
    this.centrer();
    if (direct) this.retards = [];
  }
  private renverses = new Set<Objet>();
  private retards: { t: number; f: () => void }[] = [];
  cible: { x: number; z: number } | null = null;
  private centrer() {
    const z = this.zones.slice(0, 3); this.cible = z.length ? { x: z.reduce((a, b) => a + b.x, 0) / z.length, z: z.reduce((a, b) => a + b.z, 0) / z.length } : null;
  }

  private cleMeuble = '';
  private meubler(e: Etat, direct: boolean) {
    const cam = e.visuels.filter(v => v === 'cameras').length + (e.tags.surveillance ?? 0), ecr = Math.min(4, e.visuels.filter(v => v === 'ecran').length * 2);
    const cle = [e.ere, Math.min(4, cam), ecr].join(); if (cle === this.cleMeuble && this.mobilier.length) return; this.cleMeuble = cle;
    for (const o of this.mobilier) this.detruire(o, true); this.mobilier = [];
    const add = (p: string, x: number, z: number, ry = 0, s = 1) => this.mobilier.push(this.creer(p, x, z, { ry, s, delai: 0.2 + this.mobilier.length * 0.012, direct }));
    // Place centrale
    if (e.ere <= 2) { add('etalR', 3.4, 2.4, -0.4); add('etalV', 3.6, -1.2, 0); add('etalR', -3.5, 2.2, 2.6); add('etalV', -3.4, -1.8, 3); add('charrette', 2.2, -3.6, 0.6); add('charrette', -2.4, 3.8, 2.2); if (e.ere === 2) { add('etalV', 1.4, 4, -1.2); add('etalR', -1.2, -4, 1.4); } }
    else for (const [x, z] of [[3.7, 3.7], [-3.7, 3.7], [3.7, -3.7], [-3.7, -3.7]]) { add('a3', x, z, x, 0.75); add('buisson', x * 0.75, z, 0, 0.8); }
    const rues = e.ere === 1 ? [-6, 6] : e.ere === 2 ? [-6, 6] : [-18, -6, 6, 18], l = e.ere === 1 ? 12 : 20, pas = e.ere <= 2 ? 6 : 6;
    for (const r of rues) for (let t = -l; t <= l; t += pas) {
      if (rues.some(q => Math.abs(q - t) < 1.6)) continue;
      const p = e.ere <= 2 ? 'lanterne' : 'lampadaire', off = e.ere <= 2 ? 1 : 1.25;
      add(p, r + off, t, -Math.PI / 2); if (e.ere >= 4 || (t / 3) % 4 === 0) add(p, t, r - off, 0);
    }
    if (cam) for (const a of [-18, -6, 6, 18]) for (const b of [-18, -6, 6, 18]) if (Math.min(4, cam) * 4 > (Math.abs(a * 3 + b * 5 + 200) / 6 % 16)) add('camera', a + 1.45, b + 1.45, Math.atan2(-a, -b), 1.25);
    for (const [x, z, ry] of [[4.2, 0, -Math.PI / 2], [-4.2, 0, Math.PI / 2], [0, 4.2, 0], [0, -4.2, Math.PI]].slice(0, ecr)) add('ecran', x, z, ry, 1);
  }

  /** Zones d'un changement important : renvoie l'endroit où regarder. */
  avancer(dt: number) {
    for (const r of this.retards) r.t -= dt;
    const prets = this.retards.filter(r => r.t <= 0); if (prets.length) { this.retards = this.retards.filter(r => r.t > 0); for (const r of prets) r.f(); }
    for (const o of this.objets) {
      const s = this.renverses.has(o) ? 0.8 : o.suie;
      if (Math.abs(o.suieVue - s) > 0.005) { o.suieVue += (s - o.suieVue) * Math.min(1, dt * 0.7); this.res[o.prefab].suie(o.slot, o.suieVue); }
      if (!o.sens) continue;
      if (o.delai > 0) { o.delai -= dt; continue; }
      o.t += dt * o.sens * (o.sens > 0 ? (o.grand ? 0.85 : 1.5) : 1.3);
      if (o.sens > 0 && o.t >= 1) { o.t = 1; o.sens = 0; }
      if (o.sens < 0 && o.t <= 0) { this.res[o.prefab].rendre(o.slot); this.objets.delete(o); this.renverses.delete(o); continue; }
      this.placer(o);
    }
    const T = this.monde.temps, e = this.etat;
    // Ailes et pales
    this.q.setFromEuler(this.e.set(0, 0, T * 0.7)); this.res.ailes.poser(this.ailes, this.m.compose(this.p.set(this.moulin.x, 2.27, this.moulin.z + 1.05), this.q, this.s.setScalar(1)));
    for (const p of this.pales) { this.e.set(0, p.ry, T * 1.6 + p.x, 'YXZ'); this.q.setFromEuler(this.e); this.res.pales.poser(p.slot, this.m.compose(this.p.set(p.x + Math.sin(p.ry) * 0.45, 5.4, p.z + Math.cos(p.ry) * 0.45), this.q, this.s.setScalar(1.1))); }
    this.fx.jour = 1 - this.monde.nuit * 0.75;
    // Feux, fumées
    const feux: Lot[] = [];
    for (const l of this.coeur) {
      if (l.feu > 0 && l.obj && l.obj.delai <= 0) {
        feux.push(l); const haut = ({ t0: 8.6, t1: 7.2, t2: 10.4, t3: 6.6, t4: 9.2, i0: 2.9, i1: 3.6, i2: 4.3, i3: 3.6, i4: 2.9 } as Record<string, number>)[l.obj.prefab] ?? 1.9;
        for (let k = 0; k < 2; k++) if (Math.random() < dt * 30) { const a = Math.random() * 6.28, toit = Math.random() < 0.4, R = toit ? Math.random() * 0.9 : 1.35; this.fx.flamme(l.x + Math.max(-1, Math.min(1, Math.cos(a) * 1.5)) * R, toit ? haut + 0.5 : 0.5 + Math.random() * haut, l.z + Math.max(-1, Math.min(1, Math.sin(a) * 1.5)) * R, toit ? 2.1 : 1.6); }
        if (Math.random() < dt * 3.4) this.fx.fumeeNoire(l.x, haut + 0.6, l.z, 1.1);
      } else if (l.ruine > 0 && Math.random() < dt * 0.6) this.fx.fumeeNoire(l.x, 0.6, l.z, 0.45);
      else if (l.obj && /^m\d/.test(l.obj.prefab) && l.obj.suie === 0 && l.h > 0.45 && Math.random() < dt * 0.9) this.fx.fumee(l.obj.x + 0.4, 2.9, l.obj.z, 0.8);
    }
    for (const l of this.bord) if (l.veut === 'usine' && l.obj?.sens === 0) for (const [k, h] of [[-0.8, 3.1], [0, 2.6], [0.8, 3.4]]) if (Math.random() < dt * 2.4) { const c = Math.cos(l.ry), s = Math.sin(l.ry); this.fx.fumee(l.x + (k * c - 0.8 * s) * 1.08, h + 0.5, l.z + (-k * s - 0.8 * c) * 1.08, 2, 0.75); }
    // Lumières : d'abord les feux, sinon la Triade
    for (const [k, li] of this.monde.lueurs.entries()) {
      const l = feux[Math.floor(k * feux.length / this.monde.lueurs.length)];
      if (l && k < Math.max(1, feux.length)) { li.position.set(l.x, 2.4, l.z); li.color.setHex(0xff6a1a); li.intensity = (32 + Math.sin(T * 11 + k * 3) * 8 + Math.random() * 9) * (0.6 + this.monde.nuit * 0.9); }
      else if (k === 5) { li.position.set(0, 5, 0); li.color.copy(this.triade.couleur); li.intensity = 14 + this.monde.nuit * 22 + this.triade.energie * 60; }
      else li.intensity = 0;
    }
    // Utopie : lueurs dorées ; dictature : faisceaux de surveillance
    const hm = this.monde.humeur;
    if (hm.utopie > 0.25 && Math.random() < dt * 22 * hm.utopie) this.fx.luciole((Math.random() - 0.5) * 44, 0.5 + Math.random() * 5, (Math.random() - 0.5) * 44, [1, 0.82, 0.4]);
    for (const [k, f] of this.faisceaux.entries()) {
      const v = hm.dictature * (0.35 + 0.65 * this.monde.nuit); f.visible = v > 0.03; if (!f.visible) continue;
      (f.material as THREE.ShaderMaterial).uniforms.f.value = v * 0.42;
      const a = T * 0.28 + k * 2.1; f.position.set(0, 12.6, 0); f.rotation.set(0, 0, 0); f.rotateY(a); f.rotateZ(1.16 + Math.sin(T * 0.5 + k * 2) * 0.1);
    }
    this.trafic.avancer(dt, this.monde.nuit, T);
    this.triade.avancer(dt, T);
    void e;
  }
}
