/** Pieces of shader code that several materials share. */

import * as THREE from 'three';

/** The patterns of `patterns.ts`. */
export const PATTERNS = /* glsl */ `
uniform sampler2D uNoise, uGrit, uClouds;`;

/**
 * The direction of something. A triangle without an area has none. Dividing by nothing would
 * leave a hole there, and the glow would spread it over half of the picture.
 */
export const UNIT = /* glsl */ `
vec3 unit(vec3 v) { return v / max(length(v), 1e-6); }`;

/** The baked light comes in pictures. Their white stands for more than one. */
export const BAKED = /* glsl */ `
uniform sampler2D uSkyLight, uLampLight, uRoomLight, uOpenLight, uAround;
uniform vec4 uWhite;   // What white stands for: sky, lamps, rooms, surroundings
uniform float uOpenWhite;
uniform vec3 uDay;     // Colour and strength of the sky
uniform float uLamps;  // How far the lamps are turned up
uniform vec3 uRooms;   // The same for each room
uniform vec3 uOpen;    // How far each door lets its light out
uniform vec3 uAroundLight;

vec3 unpack(vec3 packed, float white) {
  return pow(packed, vec3(2.2)) * white;
}
/** Lamps stand close to the wall, so its bumps throw shadows. relief says how much. */
vec3 bakedLight(vec2 at, float relief) {
  vec3 rooms = unpack(texture2D(uRoomLight, at).rgb, uWhite.z) * uRooms;
  // Most of the time all doors are shut.
  if (uOpen.x + uOpen.y + uOpen.z > 0.0) {
    rooms += unpack(textureLod(uOpenLight, at, 0.0).rgb, uOpenWhite) * uOpen;
  }
  return unpack(texture2D(uSkyLight, at).rgb, uWhite.x) * uDay
    + unpack(texture2D(uLampLight, at).rgb, uWhite.y) * uLamps * (1.0 + relief)
    + rooms.r * vec3(1.2, 0.74, 0.32) + rooms.g * vec3(1.02, 0.55, 0.23) + rooms.b * vec3(1.2, 0.58, 0.27);
}
/** What a mirror shows that hangs in front of the motel. */
vec3 around(vec3 way, float rough) {
  vec2 at = vec2(0.5 + atan(way.x, -way.z + 1e-6) / 6.2831853, 0.5 + asin(clamp(way.y, -1.0, 1.0)) / 3.1415927);
  return unpack(textureLod(uAround, at, rough * 7.0).rgb, uWhite.w) * uAroundLight;
}`;

/** Colours of the sky from the horizon up. The height is the sine of the angle above it. */
const HEIGHTS = [0, 0.03, 0.07, 0.12, 0.19, 0.45];
const DUSK = ['#f0925a', '#f8b77c', '#f3d4a0', '#c3d6bd', '#74aca6', '#3f757c'];
const NIGHT = ['#c0714f', '#a88069', '#6f8a84', '#3f6b70', '#24505a', '#173a46'];

const ramp = (name: string, colours: string[]) => {
  const stops = colours.map((hex) => {
    const { r, g, b } = new THREE.Color(hex);
    return `vec3(${[r, g, b].map((v) => v.toFixed(4)).join(',')})`;
  });
  const mixes = HEIGHTS.slice(1).map(
    (to, i) =>
      `c = mix(c, ${stops[i + 1]}, smoothstep(${HEIGHTS[i]!.toFixed(3)}, ${to.toFixed(3)}, up));`,
  );
  return `vec3 ${name}(float up) { vec3 c = ${stops[0]}; ${mixes.join(' ')} return c; }`;
};

/** The sky behind the motel without its clouds. */
export const EVENING = /* glsl */ `
uniform float uNight;
${ramp('dusk', DUSK)}
${ramp('night', NIGHT)}
vec3 evening(float up) {
  return mix(dusk(up), night(up), uNight);
}`;
