import * as THREE from 'three';
import { habiller } from './rendu';
import { rng } from '../simulation/rng';
import type { Ere } from '../simulation/types';

const C = 2048, M = 56, K = C / M; // pixels par unité
/** Routes, trottoirs et places : une seule texture redessinée quand la ville change. */
export class Sol {
  mesh: THREE.Mesh; private c = document.createElement('canvas'); private x: CanvasRenderingContext2D; private tex: THREE.CanvasTexture; private cle = '';
  constructor(r: THREE.WebGLRenderer) {
    this.c.width = this.c.height = C; this.x = this.c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
    const g = new THREE.PlaneGeometry(M, M).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, habiller(new THREE.MeshLambertMaterial({ map: this.tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false, false));
    this.mesh.position.y = 0.025; this.mesh.receiveShadow = true; this.mesh.renderOrder = -1;
  }
  dessiner(ere: Ere, batis: { x: number; z: number }[], brules: { x: number; z: number }[], abandon: number) {
    const cle = JSON.stringify([ere, batis.map(b => [b.x, b.z]), brules.map(b => [b.x, b.z]), abandon > 0.3]); if (cle === this.cle) return; this.cle = cle;
    const x = this.x, p = (v: number) => (v + M / 2) * K, r = rng(99);
    x.clearRect(0, 0, C, C);
    const rues = ere <= 1 ? [-6, 6] : ere === 2 ? [-6, 6, 18, -18] : [-18, -6, 6, 18], L = ere === 1 ? 13 : ere === 2 ? 20.5 : 22.5;
    const bande = (w: number, coul: string, l = L) => { x.strokeStyle = coul; x.lineWidth = w * K; x.lineCap = ere <= 2 ? 'round' : 'butt'; for (const q of rues) { x.beginPath(); x.moveTo(p(q), p(-l)); x.lineTo(p(q), p(l)); x.moveTo(p(-l), p(q)); x.lineTo(p(l), p(q)); x.stroke(); } };
    // Îlots bâtis
    if (ere >= 3) for (const b of batis) { x.fillStyle = ere === 4 ? '#b9b6ad' : '#c4bda9'; x.fillRect(p(b.x - 1.5), p(b.z - 1.5), 3 * K, 3 * K); }
    else for (const b of batis) { x.fillStyle = 'rgba(160,128,84,.35)'; x.beginPath(); x.arc(p(b.x), p(b.z), 1.5 * K, 0, 7); x.fill(); }
    // Place centrale
    x.fillStyle = ere === 1 ? '#b7986a' : ere === 2 ? '#bdb4a0' : '#cfc9bb'; x.beginPath(); x.roundRect(p(-4.7), p(-4.7), 9.4 * K, 9.4 * K, (ere <= 2 ? 3 : 0.6) * K); x.fill();
    if (ere >= 2) { x.strokeStyle = 'rgba(0,0,0,.09)'; x.lineWidth = 2; for (let q = 1; q < 9; q++) { x.beginPath(); x.arc(p(0), p(0), q * 0.55 * K, 0, 7); x.stroke(); } for (let a = 0; a < 6; a++) { x.beginPath(); x.moveTo(p(0), p(0)); x.lineTo(p(Math.cos(a * Math.PI / 3) * 4.6), p(Math.sin(a * Math.PI / 3) * 4.6)); x.stroke(); } }
    if (ere === 1) { bande(1.5, '#a4855a'); bande(1.15, '#b7986a'); }
    else if (ere === 2) {
      bande(2, '#8d8574'); bande(1.75, '#aea591');
      x.fillStyle = 'rgba(70,62,48,.22)'; for (let i = 0; i < 5200; i++) { const q = rues[Math.floor(r() * 4)], t = (r() * 2 - 1) * L, u = q + (r() - 0.5) * 1.6; x.beginPath(); if (r() < 0.5) x.ellipse(p(u), p(t), 4, 3, 0, 0, 7); else x.ellipse(p(t), p(u), 3, 4, 0, 0, 7); x.fill(); }
    } else {
      bande(2.9, '#c9c4b7'); bande(2.1, ere === 4 ? '#6a6f77' : '#757a80');
      x.strokeStyle = '#e9e4d2'; x.lineWidth = 3; x.setLineDash([20, 20]);
      for (const q of rues) { x.beginPath(); x.moveTo(p(q), p(-L)); x.lineTo(p(q), p(L)); x.moveTo(p(-L), p(q)); x.lineTo(p(L), p(q)); x.stroke(); } x.setLineDash([]);
      for (const a of rues) for (const b of rues) {
        x.fillStyle = ere === 4 ? '#6a6f77' : '#757a80'; x.fillRect(p(a - 1.05), p(b - 1.05), 2.1 * K, 2.1 * K);
        x.fillStyle = '#e9e6da'; for (let k = 0; k < 5; k++) for (const s of [-1, 1]) { x.fillRect(p(a - 0.9 + k * 0.4), p(b + s * 1.45 - 0.25), 0.2 * K, 0.5 * K); x.fillRect(p(a + s * 1.45 - 0.25), p(b - 0.9 + k * 0.4), 0.5 * K, 0.2 * K); }
      }
    }
    // Grain, herbes folles, suie
    for (let i = 0; i < 1500; i++) { x.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.06)'; const q = rues[Math.floor(r() * rues.length)], t = (r() * 2 - 1) * L, u = q + (r() - 0.5) * 1.8, w = 4 + r() * 12; r() < 0.5 ? x.fillRect(p(u), p(t), w, w) : x.fillRect(p(t), p(u), w, w); }
    if (abandon > 0.3) for (let i = 0; i < 520; i++) { const q = rues[Math.floor(r() * rues.length)], t = (r() * 2 - 1) * L, u = q + (r() - 0.5) * 2.4; x.fillStyle = `rgba(${95 + r() * 30},${125 + r() * 30},70,.75)`; x.beginPath(); const [a, b] = r() < 0.5 ? [u, t] : [t, u]; x.ellipse(p(a), p(b), 5 + r() * 16, 4 + r() * 10, r() * 3, 0, 7); x.fill(); }
    for (const b of brules) { const g = x.createRadialGradient(p(b.x), p(b.z), 0, p(b.x), p(b.z), 2.6 * K); g.addColorStop(0, 'rgba(18,14,12,.85)'); g.addColorStop(0.55, 'rgba(25,20,17,.5)'); g.addColorStop(1, 'rgba(25,20,17,0)'); x.fillStyle = g; x.fillRect(p(b.x - 3), p(b.z - 3), 6 * K, 6 * K); }
    this.tex.needsUpdate = true;
  }
}
