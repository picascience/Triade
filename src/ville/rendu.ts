import * as THREE from 'three';

/** Uniformes partagés par toute la scène : l'ambiance de la ville se règle ici. */
export const U = {
  uTemps: { value: 0 }, uNuit: { value: 0 }, uAllume: { value: 0.6 }, uMort: { value: 0 },
  uSat: { value: 1 }, uTeinte: { value: new THREE.Color(1, 1, 1) }, uFroid: { value: 0 },
};

const GRADE = /* glsl */ `
  uniform float uSat; uniform vec3 uTeinte;
  vec3 etalonner(vec3 c){ float l = dot(c, vec3(.2126,.7152,.0722)); return mix(vec3(l), c, uSat) * uTeinte; }`;

/** Ajoute l'étalonnage d'ambiance, les fenêtres, le feuillage vivant et la suie à un matériau Lambert. */
export function habiller<T extends THREE.Material>(mat: T, instances: boolean, glow = true): T {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        ${glow ? 'attribute float glow; varying float vGlow;' : ''}
        ${instances ? 'attribute vec2 iData; varying vec2 vData;' : ''}
        uniform float uTemps;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${glow ? 'vGlow = glow;' : ''}
        ${instances ? `vData = iData;
        if (glow < -.5 && glow > -1.5) {
          float ph = instanceMatrix[3].x * .6 + instanceMatrix[3].z * .4;
          transformed.x += sin(uTemps * 1.3 + ph) * .022 * position.y;
          transformed.z += cos(uTemps * 1.05 + ph) * .016 * position.y;
        }` : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        ${GRADE}
        ${glow ? 'varying float vGlow;' : ''} ${instances ? 'varying vec2 vData;' : ''}
        uniform float uNuit, uAllume, uMort, uTemps, uFroid;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${glow ? 'if (vGlow < -.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.20,.10) * (.5 + dot(diffuseColor.rgb, vec3(.8))), uMort);' : ''}
        ${instances ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.022,.02,.019), vData.y);' : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${glow ? `
        ${instances ? 'float graine = vData.x, suie = vData.y;' : 'float graine = 0., suie = 0.;'}
        if (vGlow > .99 && vGlow < 1.99) {
          float h = fract(vGlow * 7.31 + graine * 3.77);
          float on = step(h, uAllume) * (1. - step(.12, suie));
          vec3 chaud = mix(vec3(1.,.5,.14), vec3(.55,.75,1.), max(uFroid, step(.86, fract(h * 13.7)) * .8));
          totalEmissiveRadiance += chaud * on * uNuit * (.2 + .55 * fract(h * 5.1));
        } else if (vGlow > 1.99 && vGlow < 2.5) totalEmissiveRadiance += diffuseColor.rgb * (.15 + uNuit * 1.6) * (1. - suie);
        else if (vGlow > 2.5) totalEmissiveRadiance += diffuseColor.rgb * (1.1 + .25 * sin(uTemps * 3. + graine * 40.)) * (1. - suie);` : ''}`)
      .replace('#include <tonemapping_fragment>', `gl_FragColor.rgb = etalonner(gl_FragColor.rgb);
        #include <tonemapping_fragment>`);
  };
  mat.customProgramCacheKey = () => `triade-${instances}-${glow}`;
  return mat;
}

/** Rayon de l'île selon l'angle (identique côté GLSL). */
export const rayonIle = (a: number) => 38 + 2 * Math.sin(3 * a + 1) + 1.5 * Math.sin(5 * a + 2.3) + 0.8 * Math.sin(9 * a);
export const RAYON_GLSL = 'float rayonIle(float a){ return 38. + 2.*sin(3.*a+1.) + 1.5*sin(5.*a+2.3) + .8*sin(9.*a); }';

/** Réserve d'instances d'un même préfab. */
export class Reserve {
  mesh: THREE.InstancedMesh;
  private libres: number[] = [];
  private data: THREE.InstancedBufferAttribute;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, public cap: number, ombre = true) {
    const g = geo.clone();
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    g.setAttribute('iData', this.data);
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = ombre; this.mesh.receiveShadow = true;
  }
  prendre(graine: number): number {
    const i = this.libres.pop() ?? (this.n < this.cap ? this.n++ : -1);
    if (i < 0) return -1;
    this.mesh.count = this.n; this.data.setXY(i, graine, 0); this.data.needsUpdate = true;
    return i;
  }
  poser(i: number, m: THREE.Matrix4) { if (i >= 0) { this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true; } }
  suie(i: number, v: number) { if (i >= 0) { this.data.setY(i, v); this.data.needsUpdate = true; } }
  rendre(i: number) { if (i >= 0) { this.poser(i, ZERO); this.libres.push(i); } }
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export const lisse = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
