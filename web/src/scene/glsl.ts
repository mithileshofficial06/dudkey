/** Pieces of shader code that several materials share. */

/** Soft noise between 0 and 1. */
export const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += noise(p) * size;
    p = p * 2.03 + 17.1;
    size *= 0.5;
  }
  return sum;
}`;

/**
 * The direction of something. A triangle without an area has none. Dividing by nothing would
 * leave a hole there, and the glow would spread it over half of the picture.
 */
export const UNIT = /* glsl */ `
vec3 unit(vec3 v) { return v / max(length(v), 1e-6); }`;

/** The baked light comes in pictures. Their white stands for more than one. */
export const BAKED = /* glsl */ `
uniform sampler2D uSkyLight, uLampLight, uRoomLight, uAround;
uniform vec4 uWhite;   // What white stands for: sky, lamps, rooms, surroundings
uniform vec3 uDay;     // Colour and strength of the sky
uniform float uLamps;  // How far the lamps are turned up
uniform vec3 uRooms;   // The same for each room
uniform vec3 uAroundLight;

vec3 unpack(vec3 packed, float white) {
  return pow(packed, vec3(2.2)) * white;
}
vec3 bakedLight(vec2 at) {
  vec3 rooms = unpack(texture2D(uRoomLight, at).rgb, uWhite.z) * uRooms;
  return unpack(texture2D(uSkyLight, at).rgb, uWhite.x) * uDay
    + unpack(texture2D(uLampLight, at).rgb, uWhite.y) * uLamps
    + rooms.r * vec3(1.2, 0.74, 0.32) + rooms.g * vec3(1.02, 0.55, 0.23) + rooms.b * vec3(1.2, 0.58, 0.27);
}
/** What a mirror shows that hangs in front of the motel. */
vec3 around(vec3 way, float rough) {
  vec2 at = vec2(0.5 + atan(way.x, -way.z + 1e-6) / 6.2831853, 0.5 + asin(clamp(way.y, -1.0, 1.0)) / 3.1415927);
  return unpack(textureLod(uAround, at, rough * 7.0).rgb, uWhite.w) * uAroundLight;
}`;
