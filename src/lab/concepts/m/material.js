// Mock M: the rope's surface. Everything is drawn in the shader from the tube's
// aRope attribute = (distance along, cos, sin of the angle around), so it costs
// no textures:
//   - three strands laid in a right-hand helix, with dark grooves between them
//     (and a slightly scalloped outline, pushed out in the vertex shader)
//   - inside each strand, yarns twisted the other way, nearly along the rope
//   - fine fibre streaks, a little dye mottling, one strand a touch lighter
//   - a bump in world units (so the relief looks the same at hero and story size)
import * as THREE from 'three';

export const LAY = 22.0; // strand twist: radians of strand phase per world unit along the rope

const COMMON = /* glsl */ `
varying vec3 vRope;
varying float vRad;
float rHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

// opts.radiusAttr: the tube carries the radius per point in its 'glow' attribute
// opts.fixedRadius: otherwise, the radius to assume (thin twine)
// opts.scallop: how far the strands push the outline out (fraction of the radius)
export function ropeMaterial({ radiusAttr = true, fixedRadius = 0.02, scallop = 0.09, fine = true, ...extra } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    sheen: 0.85,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color('#fff4ea'),
    envMapIntensity: 0.7,
    ...extra,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec3 aRope;
         ${radiusAttr ? 'attribute float glow;' : ''}
         varying vec3 vRope;
         varying float vRad;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vRope = aRope;
         vRad = ${radiusAttr ? 'glow' : fixedRadius.toFixed(4)};
         {
           float va = atan(aRope.z, aRope.y);
           float vf = fract((3.0 * va + aRope.x * ${LAY.toFixed(1)}) / 6.2831853);
           transformed += normalize(objectNormal) * vRad * ${scallop.toFixed(3)} * (pow(sin(3.14159265 * vf), 0.6) - 0.72);
         }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float rA = atan(vRope.z, vRope.y);
         float rS = vRope.x;
         // d(angle) per pixel without the jump where atan wraps
         float rR2 = max(1e-5, dot(vRope.yz, vRope.yz));
         vec2 rdA = vec2(vRope.y * dFdx(vRope.z) - vRope.z * dFdx(vRope.y), vRope.y * dFdy(vRope.z) - vRope.z * dFdy(vRope.y)) / rR2;
         vec2 rdS = vec2(dFdx(rS), dFdy(rS));
         // the three strands
         float rSp = (3.0 * rA + rS * ${LAY.toFixed(1)}) / 6.2831853;
         float rF = fract(rSp);
         float rId = mod(floor(rSp), 3.0);
         float rProf = sin(3.14159265 * rF);
         float rCrown = sqrt(rProf);
         // yarns inside each strand, twisted the other way
         float rYp = (rA * 15.0 - rS * ${(LAY * 0.55).toFixed(2)}) / 6.2831853 + 0.35 * rNoise(vec2(rS * 6.0, rId * 9.0));
         float rYw = length(15.0 / 6.2831853 * rdA - ${(LAY * 0.55 / 6.2831853).toFixed(4)} * rdS);
         float rYarnAmt = 1.0 - smoothstep(0.22, 0.55, rYw);
         float rYarn = 0.5 + 0.5 * cos(6.2831853 * rYp);
         rYarn = mix(0.5, rYarn * rYarn * (3.0 - 2.0 * rYarn), rYarnAmt);
         // fibre streaks running with the yarns, and dye mottling along the rope
         float rFw = length(3.0 * 9.0 / 6.2831853 * rdA);
         float rFib = mix(0.5, rNoise(vec2(rF * 9.0 + rId * 17.0, rS * 30.0 - rF * 2.0)), (1.0 - smoothstep(0.3, 0.8, rFw)) * ${fine ? '1.0' : '0.0'});
         float rMot = rNoise(vec2(rS * 2.2 + rId * 5.3, rId * 3.7));
         float rAO = mix(0.28, 1.0, smoothstep(0.0, 0.85, rProf));
         float rTint = 1.0 + 0.07 * (rId - 1.0);
         diffuseColor.rgb *= rAO * rTint * (0.8 + 0.2 * rYarn) * (0.9 + 0.2 * rFib) * (0.92 + 0.16 * rMot);
         // relief in world units: strand crowns, yarn ridges
         float rH = vRad * (0.36 * rCrown + 0.035 * rYarn + 0.012 * rFib);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = clamp(roughnessFactor * mix(1.12, 0.9, rCrown) * (1.0 - 0.06 * rYarn), 0.3, 1.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           // bump mapping (Mikkelsen), with the height in world units
           vec3 sp = -vViewPosition;
           vec3 sx = dFdx(sp);
           vec3 sy = dFdy(sp);
           vec3 r1 = cross(sy, normal);
           vec3 r2 = cross(normal, sx);
           float det = dot(sx, r1) * faceDirection;
           vec3 grad = sign(det) * (dFdx(rH) * r1 + dFdy(rH) * r2);
           normal = normalize(abs(det) * normal - grad);
         }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
         reflectedLight.directSpecular *= rAO;
         reflectedLight.indirectSpecular *= rAO;
         reflectedLight.indirectDiffuse *= mix(0.6, 1.0, rAO);
         #ifdef USE_SHEEN
           sheenSpecularDirect *= rAO;
           sheenSpecularIndirect *= rAO;
         #endif`,
      );
  };
  return m;
}

// twine for the whippings and the six-letter wraps: a lit torus with a two-ply twist
export function twineMaterial(extra = {}) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.7, metalness: 0, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#fff8ee'), envMapIntensity: 0.7, ...extra });
  m.defines = { ...(m.defines || {}), USE_UV: '' };
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // an instance colour brighter than 1 means "glowing"
         float tExc = max(0.0, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - 1.0);
         vec3 tGlow = diffuseColor.rgb * tExc;
         float tw = 0.5 + 0.5 * cos(6.2831853 * (vUv.y * 2.0 + vUv.x * 36.0));
         diffuseColor.rgb *= 0.78 + 0.3 * tw;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += tGlow * 0.55;');
  };
  return m;
}
