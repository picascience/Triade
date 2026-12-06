import * as THREE from 'three';
import type { Particules } from './particules';
import type { Vote } from '../simulation/types';

export const COULEUR_VOTE: Record<Vote, number> = { POUR: 0x39ff14, CONTRE: 0xff2d3a, ABSTENTION: 0xaab4bd };
const ORANGE = new THREE.Color(0xff8a00);

/** Le monument central : trois pylônes hexagonaux, un par membre du conseil. */
export class Triade {
  groupe = new THREE.Group(); couleur = ORANGE.clone(); energie = 0; private cibleE = 0;
  private pyl: { g: THREE.Group; mat: THREE.MeshBasicMaterial; faisc: THREE.Mesh; c: THREE.Color; x: number; z: number; f: number }[] = []; private coeur: THREE.Mesh; private anneaux: THREE.Mesh[] = [];
  constructor(private fx: Particules) {
    this.groupe.scale.setScalar(1.42);
    const noir = new THREE.MeshLambertMaterial({ color: 0x2a3038, flatShading: true }), gris = new THREE.MeshLambertMaterial({ color: 0x59626a, flatShading: true });
    const bloc = (r1: number, r2: number, h: number, y: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 6), m); b.position.y = y + h / 2; b.castShadow = b.receiveShadow = true; return b; };
    this.groupe.add(bloc(2.7, 2.9, 0.25, 0, gris), bloc(2.2, 2.4, 0.22, 0.25, noir));
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3 + Math.PI / 6, g = new THREE.Group(), x = Math.cos(a) * 1.45, z = Math.sin(a) * 1.45; g.position.set(x, 0.45, z); g.rotation.y = -a + Math.PI / 2;
      g.add(bloc(0.34, 0.62, 6.4, 0, noir), bloc(0.5, 0.4, 0.4, 6.4, gris));
      const mat = new THREE.MeshBasicMaterial({ color: 0xff8a00, toneMapped: false });
      for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.6, 0.05), mat); b.position.set(0, 3.4, s * 0.44); b.rotation.x = -s * 0.038; g.add(b); }
      const tete = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.5, 6), mat); tete.position.y = 7.1; g.add(tete);
      const faisc = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.24, 30, 12, 1, true).translate(0, 15, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() }, f: { value: 0 } }, vertexShader: 'varying float v; void main(){ v = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying float v; uniform vec3 c; uniform float f; void main(){ gl_FragColor = vec4(c * f * pow(1.-v, 2.2), 1.); }' }));
      faisc.position.y = 7.2; faisc.renderOrder = 7; g.add(faisc);
      this.groupe.add(g); this.pyl.push({ g, mat, faisc, c: ORANGE.clone(), x, z, f: 0 });
    }
    this.coeur = new THREE.Mesh(new THREE.OctahedronGeometry(0.62), new THREE.MeshBasicMaterial({ color: 0xff8a00, toneMapped: false })); this.coeur.position.y = 3; this.groupe.add(this.coeur);
    for (let k = 0; k < 2; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(1.05 + k * 1.35, 0.035, 4, 6), this.coeur.material as THREE.Material); t.rotation.x = Math.PI / 2; t.position.y = k ? 6.2 : 3; this.anneaux.push(t); this.groupe.add(t); }
  }
  membres(n: number) { this.pyl.forEach((p, k) => (p.g.visible = n === 3 || k === 0)); }
  repos() { this.cibleE = 0; for (const p of this.pyl) { p.c.copy(ORANGE); p.f = 0; } this.couleur.copy(ORANGE); (this.coeur.material as THREE.MeshBasicMaterial).color.copy(ORANGE); }
  charger() { this.repos(); this.cibleE = 0.4; }
  vote(k: number, v: Vote) { const p = this.pyl[k]; if (!p) return; p.c.setHex(COULEUR_VOTE[v]); p.f = 0.75; this.energie = 1; this.fx.eclat(p.x * 1.42, 10.6, p.z * 1.42, [p.c.r, p.c.g, p.c.b], 16); }
  verdict(ok: boolean) { const c = new THREE.Color(ok ? 0x39ff14 : 0xff2d3a); this.couleur.copy(c); (this.coeur.material as THREE.MeshBasicMaterial).color.copy(c); this.energie = 1.6; this.cibleE = 0.5; for (let i = 0; i < 3; i++) this.fx.eclat(0, 3 + i * 2, 0, [c.r, c.g, c.b], 18); }
  avancer(dt: number, T: number) {
    this.energie += (this.cibleE - this.energie) * Math.min(1, dt * 1.6);
    this.coeur.rotation.y = T * (0.6 + this.energie * 4); this.coeur.position.y = 3 + Math.sin(T * 1.4) * 0.16; this.coeur.scale.setScalar(1 + this.energie * 0.3);
    this.anneaux.forEach((a, k) => { a.rotation.z = T * (k ? -0.3 : 0.5) * (1 + this.energie * 3); });
    this.pyl.forEach((p, k) => {
      p.mat.color.lerp(p.c, Math.min(1, dt * 6)); if (this.cibleE > 0 && p.f === 0) p.mat.color.copy(ORANGE).multiplyScalar(0.55 + 0.45 * Math.sin(T * 9 + k * 2));
      const u = (p.faisc.material as THREE.ShaderMaterial).uniforms; u.c.value.copy(p.c); u.f.value += (p.f - u.f.value) * Math.min(1, dt * 4); p.faisc.visible = u.f.value > 0.01;
    });
  }
}
