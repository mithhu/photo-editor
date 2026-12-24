/**
 * Multi-pass WebGL rendering pipeline.
 *
 * Pass 1 — Per-pixel color: tone, base adjustments, filter ops, HSL, curves,
 *   color grading, split tone, film emulation, selective color, posterize,
 *   solarize, channel mixer, gradient map, chromatic aberration.
 * Pass 2 — Convolution: sharpen (unsharp mask) and emboss.
 * Pass 3 — Post-effects: grain (procedural noise) and tilt-shift blur
 *   (separable Gaussian via two sub-passes) with vignette.
 *
 * Uses ping-pong framebuffers so each pass reads the previous pass's output.
 * Falls back silently if WebGL is unavailable.
 */

import { getLook, LOOK_SIZE, type LookId } from '../render/looks'
import type { Tone } from '../render/toneMath'
import { buildCurveLUT } from './curvesUtils'
import type {
  CurvePoints,
  ColorGradeZone,
  SplitTone,
  SelectiveColor,
  ChannelMixer,
  ChannelMixerChannel,
  GradientMap,
  Grain,
  TiltShift,
  HSLChannel,
} from '../types'

// ─── Shared vertex shader ────────────────────────────────────────────
const VERT_SRC: string = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

// ─── Pass 1: Per-pixel color processing ──────────────────────────────
const FRAG_COLOR: string = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image;
uniform vec2 u_resolution;

// Tone, see toneMath.ts
uniform float u_exposureGain;
uniform float u_highlights;
uniform float u_shadows;

// Basic adjustments
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_warmth;
uniform float u_tint;
uniform float u_vibrance;
uniform float u_clarity;
uniform sampler2D u_localBrightness; // average brightness of the surroundings, for the whole photo
uniform vec2 u_origin;    // where this tile starts in the photo, in pixels from the bottom left
uniform vec2 u_wholeSize; // size of the photo in pixels
uniform float u_dehaze;

// Filter preset ops (up to 6)
uniform int u_filterCount;
uniform int u_filterTypes[6];   // 0=brightness,1=contrast,2=saturate,3=sepia,4=grayscale,5=hue-rotate,6=warmth,7=tint
uniform float u_filterValues[6];
uniform float u_filterStrength;

// Filter colour table: a square of red and green for each step of blue, side by side
uniform sampler2D u_look;
uniform bool u_hasLook;

// HSL (8 color ranges × 3 channels = 24 floats)
uniform float u_hslH[8];
uniform float u_hslS[8];
uniform float u_hslL[8];
uniform bool u_hasHsl;

// Curves — baked into a 256×4 lookup texture (RGBA = RGB curve, A = master)
uniform sampler2D u_curvesLUT;
uniform bool u_hasCurves;

// Color grading
uniform vec3 u_cgShadows;
uniform vec3 u_cgMidtones;
uniform vec3 u_cgHighlights;

// Split toning
uniform float u_stShadowHue;
uniform float u_stShadowSat;
uniform float u_stHighlightHue;
uniform float u_stHighlightSat;
uniform float u_stBalance;

// Selective color
uniform bool u_selectiveEnabled;
uniform float u_selectiveHue;
uniform float u_selectiveRange;

// Film emulation — encoded as uniforms
uniform int u_filmId;
uniform float u_filmIntensity;

// Posterize / Solarize
uniform float u_posterize;
uniform float u_solarize;

// Channel mixer (3×3 matrix, row-major, divided by 100)
uniform mat3 u_channelMixer;
uniform bool u_hasChannelMixer;

// Gradient map
uniform bool u_hasGradientMap;
uniform vec3 u_gmShadowColor;
uniform vec3 u_gmHighlightColor;
uniform float u_gmIntensity;

// Chromatic aberration
uniform float u_caShift;

// ─── Helpers ─────────────────────────────────────────────────────────

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  if (mx == mn) return vec3(0.0, 0.0, l);
  float d = mx - mn;
  float s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
  float h;
  if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  h /= 6.0;
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y == 0.0) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(
    hue2rgb(p, q, hsl.x + 1.0/3.0),
    hue2rgb(p, q, hsl.x),
    hue2rgb(p, q, hsl.x - 1.0/3.0)
  );
}

const float LOOK_SIZE = ${LOOK_SIZE}.0;

vec3 applyLook(vec3 c) {
  vec3 at = clamp(c, 0.0, 1.0) * (LOOK_SIZE - 1.0);
  float square = min(floor(at.b), LOOK_SIZE - 2.0);
  vec2 uv = vec2((at.r + 0.5 + square * LOOK_SIZE) / (LOOK_SIZE * LOOK_SIZE), (at.g + 0.5) / LOOK_SIZE);
  return mix(texture2D(u_look, uv).rgb, texture2D(u_look, uv + vec2(1.0 / LOOK_SIZE, 0.0)).rgb, at.b - square);
}

vec3 applySepia(vec3 c, float amt) {
  vec3 s = vec3(
    0.393*c.r + 0.769*c.g + 0.189*c.b,
    0.349*c.r + 0.686*c.g + 0.168*c.b,
    0.272*c.r + 0.534*c.g + 0.131*c.b
  );
  return mix(c, s, amt);
}

vec3 applyGrayscale(vec3 c, float amt) {
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, vec3(g), amt);
}

vec3 applyHueRotate(vec3 c, float deg) {
  float rad = deg * 3.14159265 / 180.0;
  float cs = cos(rad);
  float sn = sin(rad);
  mat3 m = mat3(
    0.213 + cs*0.787 - sn*0.213, 0.213 - cs*0.213 + sn*0.143, 0.213 - cs*0.213 - sn*0.787,
    0.715 - cs*0.715 - sn*0.715, 0.715 + cs*0.285 + sn*0.140, 0.715 - cs*0.715 + sn*0.715,
    0.072 - cs*0.072 + sn*0.928, 0.072 - cs*0.072 - sn*0.283, 0.072 + cs*0.928 + sn*0.072
  );
  return clamp(m * c, 0.0, 1.0);
}

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Between luma and the strongest channel: a vivid red or blue is not a shadow, however low its luma */
float toneOf(vec3 c) {
  return 0.5 * (dot(c, LUMA) + max(c.r, max(c.g, c.b)));
}

/** Change brightness only: hue stays, and a colour that would clip moves towards white. */
vec3 withTone(vec3 c, float from, float to) {
  if (from < 0.0005) return c;
  vec3 o = c * (to / from);
  float mx = max(o.r, max(o.g, o.b));
  if (mx > 1.0 && mx > to) o = mix(vec3(to), o, clamp((1.0 - to) / (mx - to), 0.0, 1.0));
  return o;
}

vec3 applyTone(vec3 c) {
  if (u_exposureGain != 1.0) {
    float mx = max(c.r, max(c.g, c.b));
    float bend = u_exposureGain > 1.0 ? pow(1.0 + (pow(u_exposureGain, 4.0) - 1.0) * pow(mx, 4.0), 0.25) : 1.0;
    c *= u_exposureGain / bend;
  }
  if (u_highlights != 0.0 || u_shadows != 0.0) {
    float y = toneOf(c);
    float n = 1.0 - y;
    float dark = y * n * n * n * (u_shadows > 0.0 ? 2.0 : 0.9);
    float bright = y * y * y * (u_highlights > 0.0 ? n * 0.9 : (1.0 - 0.85 * y) * 0.7);
    c = withTone(c, y, y + u_shadows * dark + u_highlights * bright);
  }
  return c;
}

/** Warmth and tint fade out in black, which has no colour to shift */
vec3 whiteBalance(vec3 c, float warmth, float tint) {
  vec3 shift = vec3(warmth, tint, -warmth) * 0.117;
  return c + shift * smoothstep(0.0, 0.25, dot(c, LUMA));
}

float hslCentre(int i) {
  if (i == 0) return 0.0;    // red
  if (i == 1) return 30.0;   // orange
  if (i == 2) return 60.0;   // yellow
  if (i == 3) return 120.0;  // green
  if (i == 4) return 180.0;  // cyan
  if (i == 5) return 240.0;  // blue
  if (i == 6) return 280.0;  // purple
  if (i == 7) return 320.0;  // magenta
  return 360.0;              // red again
}

/** HSL sliders for a hue: each band fades into its neighbours, so skies and skin don't break into patches */
vec3 hslAdjustment(float hue) {
  float deg = hue * 360.0;
  vec3 adj = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    float centre = hslCentre(i);
    float before = i == 0 ? -1.0 : hslCentre(i - 1);
    float after = i == 8 ? 361.0 : hslCentre(i + 1);
    float w = deg < centre ? (deg - before) / (centre - before) : (after - deg) / (after - centre);
    if (w <= 0.0) continue;
    for (int j = 0; j < 8; j++) {
      if (j == i || (i == 8 && j == 0)) adj += w * vec3(u_hslH[j], u_hslS[j], u_hslL[j]);
    }
  }
  return adj;
}

// Film emulations — each as a GLSL function encoded by ID
vec3 filmTransform(vec3 c, int id) {
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 o = c;

  // 0=koji
  if (id == 0) {
    o = o * 0.94 + vec3(15.0, 12.0, 10.0) / 255.0;
    float hlW = max(0.0, (lum - 0.5) * 2.0);
    o += hlW * vec3(18.0, 8.0, -6.0) / 255.0;
    float shW = max(0.0, (0.4 - lum) * 2.5);
    o += shW * vec3(-8.0, 4.0, 14.0) / 255.0;
    float midW = 1.0 - abs(lum - 0.5) * 2.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.08 * midW);
    o = (o - 0.5) * 1.08 + 0.5;
  }
  // 1=tokyo
  else if (id == 1) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.15);
    float hlW = max(0.0, (lum - 0.4) * 2.0);
    o += hlW * vec3(-10.0, 6.0, 12.0) / 255.0;
    float shW = max(0.0, (0.35 - lum) * 3.0);
    o += shW * vec3(8.0, -6.0, 10.0) / 255.0;
    o = (o - 0.5) * 1.15 + 0.5;
    o = o * 0.96 + vec3(10.0, 10.0, 12.0) / 255.0;
  }
  // 2=portra
  else if (id == 2) {
    o = o * 0.9 + vec3(25.0, 22.0, 20.0) / 255.0;
    o += vec3(6.0, 0.0, -4.0) / 255.0;
    o = (o - 0.5) * 0.95 + 0.5;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.1);
    float hlW = max(0.0, (lum - 0.55) * 2.0);
    o += hlW * vec3(8.0, 3.0, 0.0) / 255.0;
  }
  // 3=velvia
  else if (id == 3) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o += (o - gray) * 0.35;
    o = (o - 0.5) * 1.2 + 0.5;
    float shW = max(0.0, (0.2 - lum) * 5.0);
    o -= shW * vec3(5.0) / 255.0;
  }
  // 4=superia
  else if (id == 4) {
    float midW = 1.0 - abs(lum - 0.5) * 2.0;
    o += midW * vec3(-3.0, 8.0, 0.0) / 255.0;
    float shW = max(0.0, (0.35 - lum) * 3.0);
    o += shW * vec3(-4.0, 0.0, 10.0) / 255.0;
    o = o * 0.95 + vec3(12.0, 14.0, 16.0) / 255.0;
    o = (o - 0.5) * 1.05 + 0.5;
  }
  // 5=aura
  else if (id == 5) {
    o = o * 0.82 + vec3(45.0, 40.0, 42.0) / 255.0;
    o += vec3(8.0, 2.0, -3.0) / 255.0;
    o = (o - 0.5) * 0.88 + 0.5;
    float hlW = max(0.0, (lum - 0.6) * 2.5);
    o += hlW * vec3(10.0, 0.0, 5.0) / 255.0;
  }
  // 6=havana
  else if (id == 6) {
    o = o * 0.92 + vec3(20.0, 14.0, 8.0) / 255.0;
    o += vec3(12.0, 4.0, -10.0) / 255.0;
    float hlW = max(0.0, (lum - 0.45) * 2.0);
    o += hlW * vec3(22.0, 8.0, -12.0) / 255.0;
    float shW = max(0.0, (0.35 - lum) * 3.0);
    o += shW * vec3(-10.0, 6.0, 14.0) / 255.0;
    o = (o - 0.5) * 1.1 + 0.5;
  }
  // 7=berlin
  else if (id == 7) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.35);
    o += vec3(-6.0, -2.0, 10.0) / 255.0;
    float shW = max(0.0, (0.25 - lum) * 4.0);
    o -= shW * vec3(12.0, 12.0, 8.0) / 255.0;
    o = (o - 0.5) * 1.12 + 0.5;
    o = o * 0.97 + vec3(6.0, 6.0, 8.0) / 255.0;
  }
  // 8=seoul
  else if (id == 8) {
    o = o * 0.85 + vec3(38.0, 35.0, 38.0) / 255.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.18);
    float hlW = max(0.0, (lum - 0.5) * 2.0);
    o += hlW * vec3(14.0, -4.0, 6.0) / 255.0;
    o += vec3(4.0, 0.0, 6.0) / 255.0;
    o = (o - 0.5) * 0.85 + 0.5;
  }
  // 9=paris
  else if (id == 9) {
    o = o * 0.88 + vec3(30.0, 25.0, 18.0) / 255.0;
    o += vec3(10.0, 4.0, -8.0) / 255.0;
    float hlW = max(0.0, (lum - 0.55) * 2.5);
    o += hlW * vec3(12.0, -2.0, 4.0) / 255.0;
    float midW = 1.0 - abs(lum - 0.5) * 2.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.12 * midW);
    o = (o - 0.5) * 0.9 + 0.5;
  }
  // 10=bali
  else if (id == 10) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o.r += (o.r - gray) * 0.25;
    o.g += (o.g - gray) * 0.3;
    o.b += (o.b - gray) * 0.25;
    float midW = 1.0 - abs(lum - 0.5) * 2.0;
    o += midW * vec3(0.0, 12.0, 6.0) / 255.0;
    float hlW = max(0.0, (lum - 0.5) * 2.0);
    o += hlW * vec3(14.0, 6.0, -8.0) / 255.0;
    o = (o - 0.5) * 1.1 + 0.5;
  }
  // 11=nordic
  else if (id == 11) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.45);
    o += vec3(-8.0, -4.0, 14.0) / 255.0;
    o = (o - 0.5) * 1.25 + 0.5;
    float shW = max(0.0, (0.3 - lum) * 3.0);
    o -= shW * vec3(10.0, 10.0, 6.0) / 255.0;
  }
  // 12=retroVhs
  else if (id == 12) {
    float origR = o.r;
    o.r = o.r * 0.85 + o.g * 0.1 + o.b * 0.05;
    o.g = origR * 0.05 + o.g * 0.85 + o.b * 0.1;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.25);
    o = o * 0.85 + vec3(35.0, 30.0, 32.0) / 255.0;
    o += vec3(6.0, -4.0, 4.0) / 255.0;
    o = (o - 0.5) * 0.88 + 0.5;
  }
  // 13=disposable
  else if (id == 13) {
    o += vec3(15.0, 15.0, 10.0) / 255.0;
    o = o * 0.8 + vec3(50.0, 50.0, 40.0) / 255.0;
    o += vec3(4.0, 10.0, -12.0) / 255.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.2);
    o = (o - 0.5) * 0.85 + 0.5;
  }
  // 14=cyberpunk
  else if (id == 14) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o += (o - gray) * 0.3;
    float shW = max(0.0, (0.4 - lum) * 2.5);
    o += shW * vec3(-14.0, 10.0, 16.0) / 255.0;
    float hlW = max(0.0, (lum - 0.55) * 2.5);
    o += hlW * vec3(20.0, -10.0, 14.0) / 255.0;
    o = (o - 0.5) * 1.22 + 0.5;
  }
  // 15=sunsetBlvd
  else if (id == 15) {
    o += vec3(20.0, 6.0, -18.0) / 255.0;
    o *= vec3(1.05, 0.98, 0.85);
    float hlW = max(0.0, (lum - 0.45) * 2.0);
    o += hlW * vec3(18.0, 10.0, 2.0) / 255.0;
    o = o * 0.92 + vec3(20.0, 14.0, 6.0) / 255.0;
    o = (o - 0.5) * 0.92 + 0.5;
  }
  // 16=filmNoir
  else if (id == 16) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    float v = (gray - 0.5) * 1.3 + 0.5;
    float shW = max(0.0, (0.25 - gray) * 4.0);
    v -= shW * 15.0 / 255.0;
    o = vec3(v + 8.0/255.0, v + 2.0/255.0, v - 6.0/255.0);
  }
  // 17=pastelPop
  else if (id == 17) {
    o = o * 0.75 + vec3(60.0, 55.0, 58.0) / 255.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.3);
    o += vec3(10.0, -2.0, 4.0) / 255.0;
    o = (o - 0.5) * 0.82 + 0.5;
    float hlW = max(0.0, (lum - 0.6) * 2.5);
    o += hlW * vec3(8.0, 4.0, 6.0) / 255.0;
  }
  // 18=chrome
  else if (id == 18) {
    float midW = 1.0 - abs(lum - 0.5) * 2.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.35 * midW);
    o += vec3(-4.0, -2.0, 8.0) / 255.0;
    o = (o - 0.5) * 1.3 + 0.5;
    float hlW = max(0.0, (lum - 0.7) * 3.0);
    o += hlW * vec3(12.0, 12.0, 14.0) / 255.0;
    float shW = max(0.0, (0.2 - lum) * 5.0);
    o -= shW * vec3(10.0) / 255.0;
  }
  // 19=matte
  else if (id == 19) {
    o = o * 0.78 + vec3(55.0, 52.0, 48.0) / 255.0;
    float hlW = max(0.0, (lum - 0.6) * 2.5);
    o -= hlW * vec3(15.0) / 255.0;
    o += vec3(5.0, 1.0, -4.0) / 255.0;
    o = (o - 0.5) * 0.82 + 0.5;
  }
  // 20=infrared
  else if (id == 20) {
    float origR = c.r, origG = c.g, origB = c.b;
    o.r = origG * 1.2 + origR * 0.1;
    o.g = origR * 0.6 + origG * 0.3 + 20.0/255.0;
    o.b = origB * 0.5 + origR * 0.15;
    float redW = max(0.0, (origR - 0.5) * 2.0);
    o += redW * vec3(30.0, 25.0, 10.0) / 255.0;
    float blueW = max(0.0, (origB - 0.4) * 2.0);
    o.b -= blueW * 15.0 / 255.0;
    o = (o - 0.5) * 1.18 + 0.5;
  }

  // 21=moody
  else if (id == 21) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.25);
    float shW = max(0.0, (0.35 - lum) * 3.0);
    o -= shW * vec3(15.0, 10.0, 5.0) / 255.0;
    o += vec3(-5.0, 3.0, 8.0) / 255.0;
    o = (o - 0.5) * 1.18 + 0.5;
  }
  // 22=golden
  else if (id == 22) {
    o += vec3(15.0, 8.0, -12.0) / 255.0;
    o = o * 0.9 + vec3(25.0, 18.0, 8.0) / 255.0;
    float hlW = max(0.0, (lum - 0.5) * 2.0);
    o += hlW * vec3(15.0, 8.0, 0.0) / 255.0;
    o = (o - 0.5) * 0.95 + 0.5;
  }
  // 23=faded
  else if (id == 23) {
    o = o * 0.82 + vec3(45.0, 42.0, 38.0) / 255.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.15);
    o += vec3(5.0, 0.0, -3.0) / 255.0;
    o = (o - 0.5) * 0.8 + 0.5;
  }
  // 24=neon
  else if (id == 24) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o += (o - gray) * 0.45;
    o += vec3(10.0, 5.0, 10.0) / 255.0;
    o = (o - 0.5) * 1.15 + 0.5;
  }
  // 25=cinematic
  else if (id == 25) {
    float hlW = max(0.0, (lum - 0.45) * 2.0);
    o += hlW * vec3(20.0, 8.0, -5.0) / 255.0;
    float shW = max(0.0, (0.4 - lum) * 2.5);
    o += shW * vec3(-10.0, 5.0, 15.0) / 255.0;
    o = (o - 0.5) * 1.12 + 0.5;
    o = o * 0.95 + vec3(12.0, 10.0, 10.0) / 255.0;
  }
  // 26=polaroid
  else if (id == 26) {
    o = o * 0.88 + vec3(30.0, 28.0, 22.0) / 255.0;
    o += vec3(6.0, 8.0, -6.0) / 255.0;
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.1);
    o = (o - 0.5) * 0.92 + 0.5;
  }
  // 27=midnight
  else if (id == 27) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o = mix(o, vec3(gray), 0.3);
    o += vec3(-12.0, -6.0, 18.0) / 255.0;
    float shW = max(0.0, (0.4 - lum) * 2.5);
    o.b += shW * 12.0 / 255.0;
    float hlW = max(0.0, (lum - 0.6) * 2.5);
    o.r -= hlW * 8.0 / 255.0;
    o.g -= hlW * 8.0 / 255.0;
    o = (o - 0.5) * 1.15 + 0.5;
  }
  // 28=peach
  else if (id == 28) {
    o = o * 0.85 + vec3(38.0, 30.0, 25.0) / 255.0;
    o += vec3(12.0, 4.0, -8.0) / 255.0;
    float hlW = max(0.0, (lum - 0.5) * 2.0);
    o += hlW * vec3(10.0, 5.0, 0.0) / 255.0;
    o = (o - 0.5) * 0.88 + 0.5;
  }
  // 29=emerald
  else if (id == 29) {
    float gray = dot(o, vec3(0.299, 0.587, 0.114));
    o.r += (o.r - gray) * 0.15;
    o.g += (o.g - gray) * 0.25;
    o.b += (o.b - gray) * 0.15;
    o += vec3(-8.0, 10.0, -4.0) / 255.0;
    float midW = 1.0 - abs(lum - 0.5) * 2.0;
    o.g += midW * 8.0 / 255.0;
    o = (o - 0.5) * 1.12 + 0.5;
  }

  return o;
}

void main() {
  vec2 uv = v_uv;
  vec3 c;

  // Chromatic aberration — sample R and B from offset UVs
  if (u_caShift > 0.0) {
    float shift = u_caShift / u_resolution.x;
    c.r = texture2D(u_image, vec2(uv.x - shift, uv.y)).r;
    c.g = texture2D(u_image, uv).g;
    c.b = texture2D(u_image, vec2(uv.x + shift, uv.y)).b;
  } else {
    c = texture2D(u_image, uv).rgb;
  }

  // Clarity: more (or less) difference from the surroundings, in the midtones
  if (u_clarity != 0.0) {
    float y = toneOf(c);
    float diff = dot(c, LUMA) - texture2D(u_localBrightness, (v_uv * u_resolution + u_origin) / u_wholeSize).r;
    // Large differences are edges, which would get a glow
    diff /= 1.0 + 8.0 * abs(diff);
    float mid = 4.0 * y * (1.0 - y);
    c = withTone(c, y, clamp(y + u_clarity * (u_clarity > 0.0 ? 1.4 : 0.9) * mid * diff, 0.0, 1.0));
  }

  c = applyTone(c);

  // Base adjustments
  c *= u_brightness;
  c = (c - 0.5) * u_contrast + 0.5;
  float gray = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(gray), c, u_saturation);

  if (u_warmth != 0.0 || u_tint != 0.0) c = whiteBalance(c, u_warmth, u_tint);

  // Vibrance: like saturation, but strongest on dull colours
  if (u_vibrance != 0.0) {
    float mx = max(c.r, max(c.g, c.b));
    float mn = min(c.r, min(c.g, c.b));
    float sat = clamp((mx - mn) / max(mx, 0.001), 0.0, 1.0);
    float amount = u_vibrance > 0.0 ? 1.2 * (1.0 - sat) : 1.0 - 0.6 * sat;
    c = mix(vec3(dot(c, LUMA)), c, 1.0 + u_vibrance * amount);
  }

  if (u_dehaze != 0.0) {
    float f = 1.0 + u_dehaze * 0.4;
    c = (c - 0.5) * f + 0.5;
  }

  // Filter preset ops
  vec3 unfiltered = c;
  for (int j = 0; j < 6; j++) {
    if (j >= u_filterCount) break;
    int t = u_filterTypes[j];
    float v = u_filterValues[j];
    if (t == 0) c *= v;                                      // brightness
    else if (t == 1) c = (c - 0.5) * v + 0.5;               // contrast
    else if (t == 2) { float g2 = dot(c, vec3(0.2126,0.7152,0.0722)); c = mix(vec3(g2), c, v); } // saturate
    else if (t == 3) c = applySepia(c, v);
    else if (t == 4) c = applyGrayscale(c, v);
    else if (t == 5) c = applyHueRotate(c, v);
    else if (t == 6) c = whiteBalance(c, v, 0.0);
    else if (t == 7) c = whiteBalance(c, 0.0, v);
  }
  if (u_hasLook) c = applyLook(c);
  if (u_filterStrength < 1.0) c = mix(unfiltered, c, u_filterStrength);

  // HSL adjustments
  if (u_hasHsl) {
    vec3 o = clamp(c, 0.0, 1.0);
    vec3 hsl = rgb2hsl(o);
    vec3 adj = hslAdjustment(hsl.x);
    if (adj.x != 0.0) o = hsl2rgb(vec3(fract(hsl.x + adj.x * 30.0 / 360.0), hsl.yz));
    // Saturation and luminance work on the RGB values: in HSL, pale and dark colours count as vivid
    if (adj.y != 0.0) o = clamp(mix(vec3(dot(o, LUMA)), o, 1.0 + adj.y), 0.0, 1.0);
    if (adj.z != 0.0) {
      float mx = max(o.r, max(o.g, o.b));
      float chroma = mx - min(o.r, min(o.g, o.b));
      // Greys have no hue of their own, so they stay as they are
      float l = adj.z * smoothstep(0.0, 0.5, chroma / max(mx, 0.001)) * smoothstep(0.0, 0.06, chroma);
      float y = toneOf(o);
      o = withTone(o, y, l > 0.0 ? y + l * 0.9 * y * (1.0 - y) : y * (1.0 + 0.5 * l));
    }
    if (adj != vec3(0.0)) c = o;
  }

  // Curves LUT
  if (u_hasCurves) {
    // Value 0 is the centre of the first of 256 texels, 1 the centre of the last
    vec3 at = (clamp(c, 0.0, 1.0) * 255.0 + 0.5) / 256.0;
    vec3 master = vec3(
      texture2D(u_curvesLUT, vec2(at.r, 0.875)).r,
      texture2D(u_curvesLUT, vec2(at.g, 0.875)).r,
      texture2D(u_curvesLUT, vec2(at.b, 0.875)).r
    );
    at = (master * 255.0 + 0.5) / 256.0;
    c.r = texture2D(u_curvesLUT, vec2(at.r, 0.125)).r;
    c.g = texture2D(u_curvesLUT, vec2(at.g, 0.375)).g;
    c.b = texture2D(u_curvesLUT, vec2(at.b, 0.625)).b;
  }

  // Color grading
  {
    float lum = dot(clamp(c, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
    float shW = max(0.0, 1.0 - lum * 3.0);
    float hlW = max(0.0, lum * 3.0 - 2.0);
    float midW = 1.0 - shW - hlW;
    vec3 grade = u_cgShadows * shW + u_cgMidtones * midW + u_cgHighlights * hlW;
    c += grade * 0.3;
  }

  // Split toning
  if (u_stShadowSat > 0.0 || u_stHighlightSat > 0.0) {
    float lum = dot(clamp(c, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
    // Where shadows end and highlights begin. A positive balance gives highlights more room.
    float pivot = 0.5 - u_stBalance * 0.5;
    if (u_stShadowSat > 0.0 && lum < pivot) {
      float w = (pivot - lum) / pivot;
      vec3 toneColor = hsl2rgb(vec3(u_stShadowHue, 1.0, 0.5));
      c = mix(c, toneColor * lum * 2.0, u_stShadowSat * w * 0.3);
    }
    if (u_stHighlightSat > 0.0 && lum > pivot) {
      float w = (lum - pivot) / (1.0 - pivot);
      vec3 toneColor = hsl2rgb(vec3(u_stHighlightHue, 1.0, 0.5));
      c = mix(c, toneColor + (1.0 - toneColor) * (lum * 2.0 - 1.0), u_stHighlightSat * w * 0.3);
    }
  }

  // Selective color
  if (u_selectiveEnabled) {
    vec3 hsl = rgb2hsl(clamp(c, 0.0, 1.0));
    float hueDeg = hsl.x * 360.0;
    float targetDeg = u_selectiveHue;
    float diff = abs(hueDeg - targetDeg);
    if (diff > 180.0) diff = 360.0 - diff;
    if (diff > u_selectiveRange) {
      float g3 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float desatAmt = clamp((diff - u_selectiveRange) / min(u_selectiveRange, 30.0), 0.0, 1.0);
      c = mix(c, vec3(g3), desatAmt);
    }
  }

  // Film emulation
  if (u_filmId >= 0) {
    vec3 filmed = filmTransform(clamp(c, 0.0, 1.0), u_filmId);
    c = mix(c, filmed, u_filmIntensity);
  }

  // Channel mixer
  if (u_hasChannelMixer) {
    c = u_channelMixer * clamp(c, 0.0, 1.0);
  }

  // Posterize
  if (u_posterize > 1.5) {
    float steps = u_posterize - 1.0;
    c = floor(clamp(c, 0.0, 1.0) * steps + 0.5) / steps;
  }

  // Solarize: tones above the threshold run back down towards black. At the far end the
  // threshold is 0 and the photo is a full negative.
  if (u_solarize > 0.0) {
    float t = 1.0 - u_solarize / 255.0;
    c = clamp(c, 0.0, 1.0);
    vec3 below = c * max(1.0, (1.0 - t) / max(t, 0.001));
    vec3 above = max(2.0 * t, 1.0) - c;
    c = mix(below, above, step(vec3(t), c));
  }

  // Gradient map
  if (u_hasGradientMap) {
    float lum = dot(clamp(c, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
    vec3 mapped = mix(u_gmShadowColor, u_gmHighlightColor, lum);
    c = mix(c, mapped, u_gmIntensity);
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), texture2D(u_image, v_uv).a);
}
`

// ─── Pass 2: Convolution (sharpen + emboss) ──────────────────────────
const FRAG_CONVOLVE: string = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image;
uniform vec2 u_texelSize;
uniform float u_sharpen;
uniform float u_emboss;

void main() {
  vec4 center = texture2D(u_image, v_uv);
  vec3 c = center.rgb;

  if (u_sharpen > 0.0) {
    vec3 t = texture2D(u_image, v_uv + vec2(0.0, -u_texelSize.y)).rgb;
    vec3 b = texture2D(u_image, v_uv + vec2(0.0,  u_texelSize.y)).rgb;
    vec3 l = texture2D(u_image, v_uv + vec2(-u_texelSize.x, 0.0)).rgb;
    vec3 r = texture2D(u_image, v_uv + vec2( u_texelSize.x, 0.0)).rgb;
    vec3 sharp = c * 5.0 - t - b - l - r;
    float amt = u_sharpen / 100.0;
    c = mix(c, sharp, amt);
  }

  if (u_emboss > 0.0) {
    vec3 tl = texture2D(u_image, v_uv + vec2(-u_texelSize.x, -u_texelSize.y)).rgb;
    vec3 tm = texture2D(u_image, v_uv + vec2(0.0, -u_texelSize.y)).rgb;
    vec3 tr = texture2D(u_image, v_uv + vec2( u_texelSize.x, -u_texelSize.y)).rgb;
    vec3 bl = texture2D(u_image, v_uv + vec2(-u_texelSize.x,  u_texelSize.y)).rgb;
    vec3 bm = texture2D(u_image, v_uv + vec2(0.0,  u_texelSize.y)).rgb;
    vec3 br = texture2D(u_image, v_uv + vec2( u_texelSize.x,  u_texelSize.y)).rgb;
    vec3 ml = texture2D(u_image, v_uv + vec2(-u_texelSize.x, 0.0)).rgb;
    vec3 mr = texture2D(u_image, v_uv + vec2( u_texelSize.x, 0.0)).rgb;
    vec3 embossed = (-tl - tm - ml + mr + bm + br) + 0.5;
    float amt = u_emboss / 100.0;
    c = mix(c, embossed, amt);
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), center.a);
}
`

// ─── Pass 3a: Blur horizontal (for tilt-shift) ──────────────────────
const FRAG_BLUR_H: string = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image;
uniform vec2 u_texelSize;
uniform float u_blurRadius;

void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  float r = u_blurRadius;
  for (float i = -20.0; i <= 20.0; i += 1.0) {
    if (abs(i) >= r + 1.0) continue; // the weight below reaches 0 there
    float w = 1.0 - abs(i) / (r + 1.0);
    sum += texture2D(u_image, v_uv + vec2(i * u_texelSize.x, 0.0)) * w;
    total += w;
  }
  gl_FragColor = sum / total;
}
`

// ─── Pass 3b: Blur vertical (for tilt-shift) ────────────────────────
const FRAG_BLUR_V: string = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image;
uniform vec2 u_texelSize;
uniform float u_blurRadius;

void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  float r = u_blurRadius;
  for (float i = -20.0; i <= 20.0; i += 1.0) {
    if (abs(i) >= r + 1.0) continue; // the weight below reaches 0 there
    float w = 1.0 - abs(i) / (r + 1.0);
    sum += texture2D(u_image, v_uv + vec2(0.0, i * u_texelSize.y)) * w;
    total += w;
  }
  gl_FragColor = sum / total;
}
`

// ─── Pass 3c: Tilt-shift composite + grain + vignette ────────────────
const FRAG_POST: string = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_sharp;
uniform sampler2D u_blurred;
uniform vec2 u_origin;    // where this tile starts in the photo, in pixels from the bottom left
uniform vec2 u_wholeSize; // size of the photo in pixels

// Tilt-shift
uniform int u_tsMode;
uniform float u_tsPosition;
uniform float u_tsSize;
uniform float u_tsBlur;

// Vignette
uniform float u_vignette;

// Grain
uniform float u_grainAmount;
uniform float u_grainSize;

// Film grain
uniform float u_filmGrainAmount;
uniform float u_filmGrainSize;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 sharp = texture2D(u_sharp, v_uv).rgb;
  vec3 c;
  // Everything that depends on the position uses the whole photo, so tiles join without a seam
  vec2 pixel = gl_FragCoord.xy + u_origin;
  vec2 at = pixel / u_wholeSize;

  if (u_tsBlur > 0.0) {
    vec3 blurred = texture2D(u_blurred, v_uv).rgb;
    float y = 1.0 - at.y; // position counts from the top
    float dist;
    if (u_tsMode == 1) { // radial
      float dx = at.x - 0.5;
      float dy = y - u_tsPosition;
      dist = sqrt(dx*dx + dy*dy) * 2.0;
    } else { // linear
      dist = abs(y - u_tsPosition);
    }
    float halfSize = u_tsSize * 0.5;
    float t = clamp((dist - halfSize) / max(halfSize, 0.001), 0.0, 1.0);
    float alpha = t * t;
    c = mix(sharp, blurred, alpha);
  } else {
    c = sharp;
  }

  // Grain (monochromatic)
  if (u_grainAmount > 0.0) {
    float intensity = u_grainAmount / 100.0 * 80.0 / 255.0;
    float blockSize = max(1.0, u_grainSize);
    vec2 blockCoord = floor(pixel / blockSize);
    float noise = (hash(blockCoord) - 0.5) * intensity;
    c += noise;
  }

  // Film grain
  if (u_filmGrainAmount > 0.0) {
    float strength = u_filmGrainAmount * 40.0 / 255.0;
    float noise = (hash(floor(pixel / u_filmGrainSize) + 17.0) - 0.5) * strength;
    c += noise;
  }

  // Vignette
  if (u_vignette > 0.0) {
    vec2 d = at - 0.5;
    float dist = length(d) * 1.414;
    float vig = 1.0 - smoothstep(0.3, 1.0, dist) * u_vignette * 0.8;
    c *= vig;
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), texture2D(u_sharp, v_uv).a);
}
`

// ─── WebGL state ─────────────────────────────────────────────────────

let _gl: WebGLRenderingContext | null = null
let _canvas: HTMLCanvasElement | null = null
let _programs: Record<string, WebGLProgram> = {}
let _uniforms: Record<string, Record<string, WebGLUniformLocation | null>> = {}
let _sourceTexture: WebGLTexture | null = null
let _fbos: (WebGLFramebuffer | null)[] = []
// 0-1: ping-pong for colour passes. 2-3: blur only, so blurring never overwrites the sharp image.
let _fboTextures: (WebGLTexture | null)[] = []
let _curvesTexture: WebGLTexture | null = null
let _localBrightnessTexture: WebGLTexture | null = null
let _lookTexture: WebGLTexture | null = null
let _uploadedLook: LookId | null = null
let _quadBuf: WebGLBuffer | null = null
let _lastW: number = 0, _lastH: number = 0

function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[WebGL] Shader compile error:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
  const vert = createShader(gl, gl.VERTEX_SHADER, vertSrc)
  const frag = createShader(gl, gl.FRAGMENT_SHADER, fragSrc)
  if (!vert || !frag) return null
  const prog = gl.createProgram()
  if (!prog) return null
  gl.attachShader(prog, vert)
  gl.attachShader(prog, frag)
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[WebGL] Program link error:', gl.getProgramInfoLog(prog))
    return null
  }
  return prog
}

function getUniforms(gl: WebGLRenderingContext, prog: WebGLProgram, names: string[]): Record<string, WebGLUniformLocation | null> {
  const u: Record<string, WebGLUniformLocation | null> = {}
  for (const n of names) u[n] = gl.getUniformLocation(prog, n)
  return u
}

function setupTexture(gl: WebGLRenderingContext): WebGLTexture | null {
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return tex
}

function ensureFBOs(gl: WebGLRenderingContext, w: number, h: number, count: number): void {
  if (_lastW !== w || _lastH !== h) {
    _fbos.forEach((f) => gl.deleteFramebuffer(f))
    _fboTextures.forEach((t) => gl.deleteTexture(t))
    _fbos = []
    _fboTextures = []
  }
  for (let i = _fbos.length; i < count; i++) {
    _fboTextures[i] = setupTexture(gl)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    _fbos[i] = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, _fbos[i])
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, _fboTextures[i], 0)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  _lastW = w
  _lastH = h
}

function drawQuad(gl: WebGLRenderingContext): void {
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
}

function activateProgram(gl: WebGLRenderingContext, name: string): Record<string, WebGLUniformLocation | null> {
  const prog = _programs[name]
  gl.useProgram(prog)
  const posLoc = gl.getAttribLocation(prog, 'a_pos')
  const uvLoc = gl.getAttribLocation(prog, 'a_uv')
  gl.bindBuffer(gl.ARRAY_BUFFER, _quadBuf)
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0)
  gl.enableVertexAttribArray(uvLoc)
  gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8)
  return _uniforms[name]
}

// ─── Initialization ──────────────────────────────────────────────────

export function initWebGL(): boolean {
  if (_gl) return true
  try {
    _canvas = document.createElement('canvas')
    _gl = _canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true })
    if (!_gl) return false

    const shaderPairs: Record<string, string> = {
      color: FRAG_COLOR,
      convolve: FRAG_CONVOLVE,
      blurH: FRAG_BLUR_H,
      blurV: FRAG_BLUR_V,
      post: FRAG_POST,
    }

    for (const [name, frag] of Object.entries(shaderPairs)) {
      const prog = createProgram(_gl, VERT_SRC, frag)
      if (!prog) { _gl = null; return false }
      _programs[name] = prog
    }

    const verts = new Float32Array([
      -1, -1, 0, 0,
       1, -1, 1, 0,
      -1,  1, 0, 1,
       1,  1, 1, 1,
    ])
    _quadBuf = _gl.createBuffer()
    _gl.bindBuffer(_gl.ARRAY_BUFFER, _quadBuf)
    _gl.bufferData(_gl.ARRAY_BUFFER, verts, _gl.STATIC_DRAW)

    _sourceTexture = setupTexture(_gl)
    _curvesTexture = setupTexture(_gl)
    _localBrightnessTexture = setupTexture(_gl)
    _lookTexture = setupTexture(_gl)
    _uploadedLook = null

    const colorNames: string[] = [
      'u_image', 'u_resolution', 'u_origin', 'u_wholeSize',
      'u_exposureGain', 'u_highlights', 'u_shadows', 'u_localBrightness', 'u_hasHsl',
      'u_brightness', 'u_contrast', 'u_saturation', 'u_warmth', 'u_tint',
      'u_vibrance', 'u_clarity', 'u_dehaze',
      'u_filterCount', 'u_filterStrength', 'u_look', 'u_hasLook', 'u_caShift',
      'u_curvesLUT', 'u_hasCurves',
      'u_cgShadows', 'u_cgMidtones', 'u_cgHighlights',
      'u_stShadowHue', 'u_stShadowSat', 'u_stHighlightHue', 'u_stHighlightSat', 'u_stBalance',
      'u_selectiveEnabled', 'u_selectiveHue', 'u_selectiveRange',
      'u_filmId', 'u_filmIntensity',
      'u_posterize', 'u_solarize',
      'u_channelMixer', 'u_hasChannelMixer',
      'u_hasGradientMap', 'u_gmShadowColor', 'u_gmHighlightColor', 'u_gmIntensity',
    ]
    for (let i = 0; i < 6; i++) { colorNames.push(`u_filterTypes[${i}]`); colorNames.push(`u_filterValues[${i}]`) }
    for (let i = 0; i < 8; i++) { colorNames.push(`u_hslH[${i}]`); colorNames.push(`u_hslS[${i}]`); colorNames.push(`u_hslL[${i}]`) }
    _uniforms.color = getUniforms(_gl, _programs.color, colorNames)

    _uniforms.convolve = getUniforms(_gl, _programs.convolve, ['u_image', 'u_texelSize', 'u_sharpen', 'u_emboss'])
    _uniforms.blurH = getUniforms(_gl, _programs.blurH, ['u_image', 'u_texelSize', 'u_blurRadius'])
    _uniforms.blurV = getUniforms(_gl, _programs.blurV, ['u_image', 'u_texelSize', 'u_blurRadius'])
    _uniforms.post = getUniforms(_gl, _programs.post, [
      'u_sharp', 'u_blurred', 'u_origin', 'u_wholeSize',
      'u_tsMode', 'u_tsPosition', 'u_tsSize', 'u_tsBlur',
      'u_vignette',
      'u_grainAmount', 'u_grainSize',
      'u_filmGrainAmount', 'u_filmGrainSize',
    ])

    return true
  } catch (e) {
    console.warn('[WebGL] Init failed:', e)
    _gl = null
    return false
  }
}

export function isWebGLAvailable(): boolean {
  return !!_gl || initWebGL()
}

function getMaxTextureSize(): number {
  if (!isWebGLAvailable()) return 4096
  return Math.min(_gl!.getParameter(_gl!.MAX_TEXTURE_SIZE), _gl!.getParameter(_gl!.MAX_RENDERBUFFER_SIZE)) || 4096
}

/** Forget a lost context so the next render builds a fresh one. */
function resetWebGL(): void {
  _gl?.getExtension('WEBGL_lose_context')?.loseContext()
  _gl = null
  _canvas = null
  _programs = {}
  _uniforms = {}
  _fbos = []
  _fboTextures = []
  _lastW = 0
  _lastH = 0
}

// ─── Curve LUT baking ────────────────────────────────────────────────

function uploadCurvesLUT(gl: WebGLRenderingContext, curves: CurvePoints): void {
  const rgbLUT: Uint8Array = buildCurveLUT(curves.rgb)
  const rLUT: Uint8Array = buildCurveLUT(curves.red)
  const gLUT: Uint8Array = buildCurveLUT(curves.green)
  const bLUT: Uint8Array = buildCurveLUT(curves.blue)
  const data = new Uint8Array(256 * 4 * 4)
  for (let i = 0; i < 256; i++) {
    data[i * 4] = rLUT[i]; data[i * 4 + 1] = 0; data[i * 4 + 2] = 0; data[i * 4 + 3] = 255
    data[256 * 4 + i * 4] = 0; data[256 * 4 + i * 4 + 1] = gLUT[i]; data[256 * 4 + i * 4 + 2] = 0; data[256 * 4 + i * 4 + 3] = 255
    data[512 * 4 + i * 4] = 0; data[512 * 4 + i * 4 + 1] = 0; data[512 * 4 + i * 4 + 2] = bLUT[i]; data[512 * 4 + i * 4 + 3] = 255
    data[768 * 4 + i * 4] = rgbLUT[i]; data[768 * 4 + i * 4 + 1] = 0; data[768 * 4 + i * 4 + 2] = 0; data[768 * 4 + i * 4 + 3] = 255
  }
  gl.bindTexture(gl.TEXTURE_2D, _curvesTexture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
}

function uploadLook(gl: WebGLRenderingContext, id: LookId): void {
  const look = getLook(id)
  const data = new Uint8Array(LOOK_SIZE ** 3 * 4)
  for (let blue = 0; blue < LOOK_SIZE; blue++) {
    for (let green = 0; green < LOOK_SIZE; green++) {
      for (let red = 0; red < LOOK_SIZE; red++) {
        const from = (red + (green + blue * LOOK_SIZE) * LOOK_SIZE) * 3
        const to = (red + (blue + green * LOOK_SIZE) * LOOK_SIZE) * 4
        data[to] = look[from]
        data[to + 1] = look[from + 1]
        data[to + 2] = look[from + 2]
        data[to + 3] = 255
      }
    }
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LOOK_SIZE ** 2, LOOK_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
}

// ─── Film emulation ID mapping ───────────────────────────────────────
const FILM_ID_MAP: Record<string, number> = {
  koji: 0, tokyo: 1, portra: 2, velvia: 3, superia: 4, aura: 5,
  havana: 6, berlin: 7, seoul: 8, paris: 9, bali: 10, nordic: 11,
  retroVhs: 12, disposable: 13, cyberpunk: 14, sunsetBlvd: 15,
  filmNoir: 16, pastelPop: 17, chrome: 18, matte: 19, infrared: 20,
  moody: 21, golden: 22, faded: 23, neon: 24, cinematic: 25,
  polaroid: 26, midnight: 27, peach: 28, emerald: 29,
}

// Filter type name to int
const FILTER_TYPE_MAP: Record<string, number> = { brightness: 0, contrast: 1, saturate: 2, sepia: 3, grayscale: 4, 'hue-rotate': 5, warmth: 6, tint: 7 }

// ─── Render params interface ─────────────────────────────────────────

interface FilterOp {
  type: string
  value: number
}

export interface WebGLRenderParams {
  tone?: Tone
  brightness?: number
  contrast?: number
  saturation?: number
  warmth?: number
  tint?: number
  vibrance?: number
  clarity?: number
  dehaze?: number
  filterOps?: FilterOp[]
  look?: LookId
  filterStrength?: number
  hsl?: Record<string, HSLChannel>
  curves?: CurvePoints
  colorGrade?: {
    shadows: ColorGradeZone
    midtones: ColorGradeZone
    highlights: ColorGradeZone
  }
  splitTone?: Partial<SplitTone>
  selectiveColor?: SelectiveColor
  filmEmulation?: string | null
  filmIntensity?: number
  posterize?: number
  solarize?: number
  channelMixer?: ChannelMixer
  gradientMap?: GradientMap
  chromaticAberration?: number
  sharpen?: number
  emboss?: number
  vignette?: number
  grain?: Grain
  filmGrain?: number
  tiltShift?: Partial<TiltShift>
  /** Output pixels per preview pixel. Keeps grain, blur and sharpening the size seen on screen. */
  effectScale?: number
}

// ─── Main render function ────────────────────────────────────────────

/** The blur shaders look at most this many steps to each side */
const MAX_BLUR = 20

/** The part of a photo in `sourceCanvas`, when the photo is done in tiles */
export interface PhotoPart {
  /** Top left corner in the photo, in pixels */
  x: number
  y: number
  whole: { w: number; h: number }
}

/** How far beyond its own edges a tile must reach for blurs, sharpening and colour shifts, in pixels */
export function reachOf({ chromaticAberration = 0, sharpen = 0, emboss = 0, tiltShift, effectScale = 1 }: WebGLRenderParams): number {
  const blur = Math.min(tiltShift?.blur ?? 0, MAX_BLUR)
  return Math.ceil(chromaticAberration * effectScale)
    + (sharpen > 0 || emboss > 0 ? Math.ceil(effectScale) + 1 : 0)
    + (blur > 0 ? 2 * Math.ceil((blur + 1) * effectScale) + Math.min(MAX_BLUR, Math.ceil(effectScale)) : 0)
    + 1
}

/**
 * Render sourceCanvas through the full multi-pass WebGL pipeline.
 * `localBrightness` is only needed for clarity.
 * Returns the WebGL output canvas or null on failure.
 */
export function renderWithWebGL(
  sourceCanvas: HTMLCanvasElement,
  params: WebGLRenderParams,
  localBrightness: ImageData | null,
  part?: PhotoPart,
): HTMLCanvasElement | null {
  if (_gl?.isContextLost()) resetWebGL()
  if (!_gl && !initWebGL()) return null
  const gl = _gl!
  while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost()) { /* discard errors from earlier renders */ }

  const w: number = sourceCanvas.width
  const h: number = sourceCanvas.height
  const whole = part?.whole ?? { w, h }
  const originX: number = part?.x ?? 0
  const originY: number = part ? whole.h - part.y - h : 0
  if (Math.max(w, h) > getMaxTextureSize()) return null
  if (_canvas!.width !== w || _canvas!.height !== h) {
    _canvas!.width = w
    _canvas!.height = h
  }
  // Browsers may silently hand out a smaller buffer than requested.
  if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) return null
  gl.viewport(0, 0, w, h)

  ensureFBOs(gl, w, h, (params.tiltShift?.blur ?? 0) > 0 ? 4 : 2)

  gl.bindTexture(gl.TEXTURE_2D, _sourceTexture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)

  let readTex: WebGLTexture | null = _sourceTexture
  let pingPong: number = 0

  function renderPass(programName: string, setupFn: (u: Record<string, WebGLUniformLocation | null>) => void, bank = 0): void {
    const target = bank + pingPong
    const u = activateProgram(gl, programName)
    gl.bindFramebuffer(gl.FRAMEBUFFER, _fbos[target])
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, readTex)
    setupFn(u)
    drawQuad(gl)
    readTex = _fboTextures[target]
    pingPong = 1 - pingPong
  }

  // ── Pass 1: Color ──────────────────────────────────────────────────
  const {
    tone,
    brightness = 1, contrast = 1, saturation = 1, warmth = 0, tint = 0,
    vibrance = 0, clarity = 0, dehaze = 0,
    filterOps, look, filterStrength = 1, hsl, curves, colorGrade, splitTone, selectiveColor,
    filmEmulation, filmIntensity = 1,
    posterize = 0, solarize = 0, channelMixer, gradientMap,
    chromaticAberration = 0,
    sharpen = 0, emboss = 0,
    vignette = 0, grain, filmGrain = 0,
    tiltShift, effectScale = 1,
  } = params

  renderPass('color', (u) => {
    gl.uniform1i(u['u_image'], 0)
    gl.uniform2f(u['u_resolution'], w, h)
    gl.uniform2f(u['u_origin'], originX, originY)
    gl.uniform2f(u['u_wholeSize'], whole.w, whole.h)
    gl.uniform1f(u['u_exposureGain'], tone?.gain ?? 1)
    gl.uniform1f(u['u_highlights'], tone?.highlights ?? 0)
    gl.uniform1f(u['u_shadows'], tone?.shadows ?? 0)
    gl.uniform1f(u['u_brightness'], brightness)
    gl.uniform1f(u['u_contrast'], contrast)
    gl.uniform1f(u['u_saturation'], saturation)
    gl.uniform1f(u['u_warmth'], warmth)
    gl.uniform1f(u['u_tint'], tint)
    gl.uniform1f(u['u_vibrance'], vibrance)
    gl.uniform1f(u['u_clarity'], clarity)
    gl.uniform1f(u['u_dehaze'], dehaze)
    gl.uniform1f(u['u_caShift'], chromaticAberration * effectScale)

    const ops: FilterOp[] = filterOps || []
    gl.uniform1i(u['u_filterCount'], Math.min(ops.length, 6))
    for (let i = 0; i < 6; i++) {
      const op: FilterOp | undefined = ops[i]
      gl.uniform1i(u[`u_filterTypes[${i}]`], op ? (FILTER_TYPE_MAP[op.type] ?? 0) : 0)
      gl.uniform1f(u[`u_filterValues[${i}]`], op ? op.value : 0)
    }

    const hslRanges: string[] = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'magenta']
    gl.uniform1i(u['u_hasHsl'], hsl && Object.values(hsl).some((ch) => ch.h || ch.s || ch.l) ? 1 : 0)
    for (let i = 0; i < 8; i++) {
      const ch: HSLChannel = hsl?.[hslRanges[i]] || { h: 0, s: 0, l: 0 }
      gl.uniform1f(u[`u_hslH[${i}]`], ch.h)
      gl.uniform1f(u[`u_hslS[${i}]`], ch.s)
      gl.uniform1f(u[`u_hslL[${i}]`], ch.l)
    }

    const hasCurves: boolean = !!(curves && Object.entries(curves).some(([, pts]) =>
      pts.length > 2 || (pts.length === 2 && (pts[0][0] !== 0 || pts[0][1] !== 0 || pts[1][0] !== 1 || pts[1][1] !== 1))
    ))
    gl.uniform1i(u['u_hasCurves'], hasCurves ? 1 : 0)
    // Units 1 to 3 are bound even when unused: the last pass of the previous render leaves
    // the texture we are about to draw into on unit 1, and reading that is a GL error.
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, _curvesTexture)
    if (hasCurves) uploadCurvesLUT(gl, curves!)
    gl.uniform1i(u['u_curvesLUT'], 1)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, _localBrightnessTexture)
    if (clarity !== 0 && localBrightness) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, localBrightness)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    }
    gl.uniform1i(u['u_localBrightness'], 2)
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, _lookTexture)
    if (look && look !== _uploadedLook) {
      uploadLook(gl, look)
      _uploadedLook = look
    }
    gl.uniform1i(u['u_look'], 3)
    gl.uniform1i(u['u_hasLook'], look ? 1 : 0)
    gl.uniform1f(u['u_filterStrength'], filterStrength)
    gl.activeTexture(gl.TEXTURE0)

    const cg = colorGrade || { shadows: { r: 0, g: 0, b: 0 }, midtones: { r: 0, g: 0, b: 0 }, highlights: { r: 0, g: 0, b: 0 } }
    gl.uniform3f(u['u_cgShadows'], cg.shadows?.r || 0, cg.shadows?.g || 0, cg.shadows?.b || 0)
    gl.uniform3f(u['u_cgMidtones'], cg.midtones?.r || 0, cg.midtones?.g || 0, cg.midtones?.b || 0)
    gl.uniform3f(u['u_cgHighlights'], cg.highlights?.r || 0, cg.highlights?.g || 0, cg.highlights?.b || 0)

    const st: Partial<SplitTone> = splitTone || {}
    gl.uniform1f(u['u_stShadowHue'], st.shadowHue || 0)
    gl.uniform1f(u['u_stShadowSat'], st.shadowSat || 0)
    gl.uniform1f(u['u_stHighlightHue'], st.highlightHue || 0)
    gl.uniform1f(u['u_stHighlightSat'], st.highlightSat || 0)
    gl.uniform1f(u['u_stBalance'], st.balance || 0)

    gl.uniform1i(u['u_selectiveEnabled'], selectiveColor?.enabled ? 1 : 0)
    gl.uniform1f(u['u_selectiveHue'], selectiveColor?.hue || 0)
    gl.uniform1f(u['u_selectiveRange'], selectiveColor?.range || 30)

    const filmId: number = filmEmulation ? (FILM_ID_MAP[filmEmulation] ?? -1) : -1
    gl.uniform1i(u['u_filmId'], filmId)
    gl.uniform1f(u['u_filmIntensity'], filmIntensity)

    gl.uniform1f(u['u_posterize'], posterize)
    gl.uniform1f(u['u_solarize'], solarize)

    const cm = channelMixer
    const hasCM: boolean = !!(cm && (cm.red?.g !== 0 || cm.red?.b !== 0 || cm.green?.r !== 0 || cm.green?.b !== 0 || cm.blue?.r !== 0 || cm.blue?.g !== 0 ||
      cm.red?.r !== 100 || cm.green?.g !== 100 || cm.blue?.b !== 100))
    gl.uniform1i(u['u_hasChannelMixer'], hasCM ? 1 : 0)
    if (hasCM && cm) {
      const part = (row: keyof ChannelMixer, from: keyof ChannelMixerChannel): number => (cm[row]?.[from] ?? (row[0] === from ? 100 : 0)) / 100
      gl.uniformMatrix3fv(u['u_channelMixer'], false, [
        part('red', 'r'), part('green', 'r'), part('blue', 'r'),
        part('red', 'g'), part('green', 'g'), part('blue', 'g'),
        part('red', 'b'), part('green', 'b'), part('blue', 'b'),
      ])
    } else {
      gl.uniformMatrix3fv(u['u_channelMixer'], false, [1, 0, 0, 0, 1, 0, 0, 0, 1])
    }

    const gm = gradientMap
    const hasGM: boolean = !!gm?.enabled
    gl.uniform1i(u['u_hasGradientMap'], hasGM ? 1 : 0)
    if (hasGM && gm) {
      const sh = hexToVec3(gm.shadows)
      const hl = hexToVec3(gm.highlights)
      gl.uniform3f(u['u_gmShadowColor'], sh[0], sh[1], sh[2])
      gl.uniform3f(u['u_gmHighlightColor'], hl[0], hl[1], hl[2])
      gl.uniform1f(u['u_gmIntensity'], gm.intensity ?? 0.7)
    }
  })

  // ── Pass 2: Convolution (sharpen + emboss) ─────────────────────────
  if (sharpen > 0 || emboss > 0) {
    renderPass('convolve', (u) => {
      gl.uniform1i(u['u_image'], 0)
      gl.uniform2f(u['u_texelSize'], effectScale / w, effectScale / h)
      gl.uniform1f(u['u_sharpen'], sharpen)
      gl.uniform1f(u['u_emboss'], emboss)
    })
  }

  // ── Pass 3: Post-effects (tilt-shift blur + grain + vignette) ──────
  const ts: Partial<TiltShift> = tiltShift || {}
  const tsBlur: number = ts.blur || 0
  const hasPost: boolean = vignette > 0 || tsBlur > 0 || ((grain?.amount ?? 0) > 0) || filmGrain > 0

  const sharpTex: WebGLTexture | null = readTex
  let blurredTex: WebGLTexture | null = readTex

  if (tsBlur > 0) {
    const blur = (radius: number, step: number): void => {
      for (const pass of ['blurH', 'blurV']) {
        renderPass(pass, (u) => {
          gl.uniform1i(u['u_image'], 0)
          gl.uniform2f(u['u_texelSize'], step / w, step / h)
          gl.uniform1f(u['u_blurRadius'], radius)
        }, 2)
      }
    }
    const blurRadius: number = Math.min(tsBlur, MAX_BLUR)
    blur(blurRadius, effectScale)
    blur(blurRadius, effectScale)
    // Wide steps skip pixels; a small dense blur removes the pattern they leave.
    if (effectScale > 1) blur(Math.min(MAX_BLUR, Math.ceil(effectScale)), 1)
    blurredTex = readTex
    readTex = sharpTex
  }

  if (hasPost) {
    const u = activateProgram(gl, 'post')
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, sharpTex)
    gl.uniform1i(u['u_sharp'], 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, blurredTex)
    gl.uniform1i(u['u_blurred'], 1)
    gl.activeTexture(gl.TEXTURE0)

    gl.uniform2f(u['u_origin'], originX, originY)
    gl.uniform2f(u['u_wholeSize'], whole.w, whole.h)
    gl.uniform1i(u['u_tsMode'], ts.mode === 'radial' ? 1 : 0)
    gl.uniform1f(u['u_tsPosition'], (ts.position ?? 50) / 100)
    gl.uniform1f(u['u_tsSize'], Math.max(0.01, (ts.size ?? 30) / 100))
    gl.uniform1f(u['u_tsBlur'], tsBlur)
    gl.uniform1f(u['u_vignette'], vignette)
    gl.uniform1f(u['u_grainAmount'], grain?.amount || 0)
    gl.uniform1f(u['u_grainSize'], (grain?.size || 1) * effectScale)
    gl.uniform1f(u['u_filmGrainAmount'], filmGrain)
    gl.uniform1f(u['u_filmGrainSize'], Math.max(1, effectScale))

    drawQuad(gl)
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    const u = activateProgram(gl, 'post')
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, readTex)
    gl.uniform1i(u['u_sharp'], 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, readTex)
    gl.uniform1i(u['u_blurred'], 1)
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform2f(u['u_origin'], originX, originY)
    gl.uniform2f(u['u_wholeSize'], whole.w, whole.h)
    gl.uniform1i(u['u_tsMode'], 0)
    gl.uniform1f(u['u_tsPosition'], 0.5)
    gl.uniform1f(u['u_tsSize'], 0.5)
    gl.uniform1f(u['u_tsBlur'], 0.0)
    gl.uniform1f(u['u_vignette'], 0.0)
    gl.uniform1f(u['u_grainAmount'], 0.0)
    gl.uniform1f(u['u_grainSize'], 1.0)
    gl.uniform1f(u['u_filmGrainAmount'], 0.0)
    gl.uniform1f(u['u_filmGrainSize'], 1.0)
    drawQuad(gl)
  }

  // Running out of graphics memory leaves a blank canvas and raises no exception.
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
    resetWebGL()
    return null
  }
  return _canvas
}

// ─── Helpers ─────────────────────────────────────────────────────────

function hexToVec3(hex: string): [number, number, number] {
  if (!hex || hex.length < 7) return [0, 0, 0]
  const r: number = parseInt(hex.slice(1, 3), 16) / 255
  const g: number = parseInt(hex.slice(3, 5), 16) / 255
  const b: number = parseInt(hex.slice(5, 7), 16) / 255
  return [r, g, b]
}
