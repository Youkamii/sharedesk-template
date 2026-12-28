import type { WallpaperScene } from "@/lib/wallpapers";

// 좌표는 모두 1536×1024 그림의 픽셀이고 y는 아래로 커진다. 그림의 도트 한 칸이 약 3px이라
// 움직임도 3px 단위로 끊어 그림과 같은 결을 낸다.
// 마스크: 빨강 = 물, 초록 = 하늘과 먼 풍경, 파랑 = 불빛.
export const SCENES: Record<
  WallpaperScene,
  { fps: number; horizon?: number; body: string }
> = {
  tide: {
    fps: 15,
    horizon: 545,
    body: `
      col = water(p, m.r, 1.0);
      col += glints(p, 285.0) * m.r;
      col *= 1.0 + twinkle(p, col) * m.g;
      // 등대 불빛이 천천히 돌아온다.
      vec2 d = p - vec2(921.0, 508.0);
      float turn = pow(max(0.0, cos(t * 0.45)), 6.0);
      float beam = smoothstep(0.085, 0.0, abs(d.y / min(d.x, -1.0) + 0.09)) * step(d.x, 0.0);
      col += vec3(0.75, 0.8, 0.65) * beam * turn * 0.2 * smoothstep(620.0, 40.0, -d.x) * m.g;
      col += vec3(1.0, 0.9, 0.6) * exp(-length(d) / 9.0) * (0.2 + turn);
    `,
  },
  rain: {
    fps: 20,
    horizon: 780,
    body: `
      col = water(p, m.r, 0.45);
      col += ripples(p) * m.r;
      col += vec3(0.55, 0.7, 0.9) * (
        rain(p, 9.0, 520.0, 34.0, 0.45) * 0.16 * m.g +
        rain(p + 311.0, 17.0, 800.0, 60.0, 0.5) * 0.2 * max(m.g, 0.35) +
        rain(p + 97.0, 41.0, 1150.0, 105.0, 0.5) * 0.24 * max(m.g, 0.3));
    `,
  },
  snow: {
    fps: 15,
    body: `
      col = mix(col, vec3(0.86, 0.92, 1.0),
        max(max(snow(p, 34.0, 26.0, 3.0, 0.5) * 0.4 * m.g,
                snow(p + 500.0, 62.0, 44.0, 3.0, 0.55) * 0.65 * max(m.g, 0.55)),
            snow(p + 900.0, 128.0, 74.0, 4.5, 0.45) * 0.85));
    `,
  },
  aurora: {
    fps: 15,
    horizon: 692,
    body: `
      col = water(p, m.r, 0.6) * (1.0 + twinkle(p, col) * m.g);
      col += aurora(p) * m.g;
      vec2 mirrored = vec2(p.x + shift(p, 0.6), 2.0 * HORIZON - p.y);
      col += aurora(mirrored) * m.r * 0.55;
    `,
  },
  firefly: {
    fps: 15,
    horizon: 700,
    body: `
      col = water(p, m.r, 0.5);
      float mist = noise(vec2(p.x / 260.0 - t * 0.05, p.y / 60.0)) * noise(vec2(p.x / 90.0 + t * 0.03, p.y / 40.0));
      col += vec3(0.32, 0.5, 0.52) * mist * 0.26 * smoothstep(340.0, 600.0, p.y) * smoothstep(728.0, 640.0, p.y) * smoothstep(850.0, 560.0, p.x) * m.g;
      col += fireflies(p);
    `,
  },
};

export const VERTEX_SHADER = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = vec2(corner.x + 1.0, 1.0 - corner.y) * 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

export function fragmentShader(scene: WallpaperScene) {
  const { horizon = 1024, body } = SCENES[scene];
  return `
precision highp float;
varying vec2 uv;
uniform sampler2D art;
uniform sampler2D mask;
uniform float t;
const vec2 SIZE = vec2(1536.0, 1024.0);
const float HORIZON = ${horizon.toFixed(1)};

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 art3(vec2 p) { return texture2D(art, p / SIZE).rgb; }

// 수평선에서 0, 화면 아래에서 1. 원근 때문에 먼 물결은 촘촘하고 가까운 물결은 넓다.
float nearness(vec2 p) { return clamp((p.y - HORIZON) / (SIZE.y - HORIZON), 0.0, 1.0); }

// 물결이 이쪽으로 밀려오며 그 줄을 좌우로 민다.
float shift(vec2 p, float strength) {
  float d = nearness(p);
  float row = floor(p.y / 3.0) * 3.0;
  float depth = 1.0 / (nearness(vec2(0.0, row)) + 0.07);
  float wave = sin(depth * 7.0 + t * 1.5 + p.x * 0.004)
             + 0.6 * sin(depth * 17.0 + t * 2.3 - p.x * 0.007)
             + 0.5 * sin(row * 0.9 + t * 1.1);
  return floor(wave * (1.0 + 7.0 * d) * strength / 3.0 + 0.5) * 3.0;
}
vec3 water(vec2 p, float amount, float strength) {
  vec3 still = art3(p);
  if (amount < 0.5) return still;
  vec2 moved = vec2(p.x + shift(p, strength), p.y);
  // 물 밖(바위·난간)의 색을 끌어오지 않는다.
  vec3 col = texture2D(mask, moved / SIZE).r > 0.5 ? art3(moved) : still;
  float d = nearness(p);
  float depth = 1.0 / (d + 0.07);
  vec2 q = floor(p / 3.0) * 3.0;
  // 가까운 물결도 납작한 줄로 남게 화면 줄을 섞고, 밝기는 도트 그림처럼 세 단으로 끊는다.
  float swell = noise(vec2(q.x / (50.0 + 300.0 * d) + t * 0.05, depth * 4.0 - q.y * 0.012 + t * 0.6));
  float chop = noise(vec2(q.x / (12.0 + 46.0 * d) - t * 0.15, depth * 15.0 - q.y * 0.13 + t * 1.5));
  float fine = noise(vec2(q.x / (5.0 + 16.0 * d) + t * 0.3, q.y / 3.0 + floor(t * 3.0) * 5.0));
  float grain = mod(q.x / 3.0 + q.y / 3.0, 2.0) * 0.12;
  float crest = floor(smoothstep(0.5, 0.86, swell * 0.42 + chop * 0.5 + fine * 0.16) * 3.0 + grain + 0.3) / 3.0;
  float trough = floor((swell - 0.5) * 10.0 + grain) / 10.0;
  col *= 1.0 + trough * 0.3 * strength;
  return col + vec3(0.13, 0.21, 0.31) * crest * (0.4 + 0.3 * d) * strength;
}
// 달빛 길 위에서 잘게 부서지는 반짝임.
vec3 glints(vec2 p, float moonX) {
  float d = nearness(p);
  vec2 cell = floor(vec2((p.x + shift(p, 1.0)) / (6.0 + 12.0 * d), p.y / 3.0));
  float phase = hash(cell);
  float lit = step(0.80 + 0.09 * d, hash(cell + floor(t * 2.2 + phase * 9.0) * 7.0));
  float path = exp(-pow((p.x - moonX) / (26.0 + 120.0 * d), 2.0));
  return vec3(0.8, 0.82, 0.68) * lit * path * (0.75 - 0.4 * d);
}
float twinkle(vec2 p, vec3 col) {
  float bright = smoothstep(0.3, 0.6, max(col.r, col.b));
  // 둘레가 어두운 작은 점만 별이다 — 달·구름·눈 덮인 산은 반짝이지 않는다.
  vec3 around = max(max(art3(p + vec2(9, 0)), art3(p - vec2(9, 0))), max(art3(p + vec2(0, 9)), art3(p - vec2(0, 9))));
  bright *= step(max(around.r, around.b), 0.36);
  float phase = hash(floor(p / 12.0)) * 40.0;
  return bright * (0.55 * sin(t * (0.8 + fract(phase) * 1.6) + phase) - 0.15);
}
float rain(vec2 p, float gap, float speed, float len, float density) {
  p.x += p.y * 0.14;
  float column = floor(p.x / gap);
  float seed = hash(vec2(column, gap));
  if (fract(p.x / gap) * gap > (gap > 30.0 ? 3.0 : 2.0)) return 0.0;
  float period = len * 5.0;
  float fall = (p.y - t * speed * (0.85 + 0.3 * seed)) / period + seed * 13.0;
  float on = step(hash(vec2(column, floor(fall))), density);
  float along = fract(fall) * 5.0;
  return on * step(along, 1.0) * along;
}
// 웅덩이에 떨어진 빗방울이 납작한 동심원으로 퍼진다.
vec3 ripples(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? 54.0 : 88.0;
    vec2 q = (floor(p / 3.0) * 3.0 + float(i) * 37.0) / vec2(size, size * 0.42);
    vec2 cell = floor(q);
    float seed = hash(cell + float(i) * 19.0);
    float clock = t * 1.3 + seed * 17.0;
    float age = fract(clock);
    vec2 middle = 0.5 + 0.24 * (vec2(hash(cell + floor(clock)), hash(cell - floor(clock))) - 0.5);
    float ring = abs(length(fract(q) - middle) - age * 0.36);
    sum += smoothstep(0.045, 0.0, ring) * (1.0 - age);
  }
  return vec3(0.5, 0.65, 0.8) * sum * 0.4;
}
float snow(vec2 p, float gap, float speed, float size, float density) {
  p.x += sin(t * 0.5 + gap) * 14.0 - t * speed * 0.25;
  p.y -= t * speed;
  vec2 cell = floor(p / gap);
  float seed = hash(cell + gap);
  if (seed > density) return 0.0;
  vec2 home = vec2(hash(cell + 3.7), hash(cell + 8.1)) * (gap - size * 4.0) + size * 2.0;
  home.x += sin(t * (0.6 + seed) + seed * 40.0) * size;
  vec2 d = abs(p - cell * gap - home);
  // 네모가 아니라 모서리를 깎은 도트 눈송이.
  return step(max(d.x, d.y), size) * step(d.x + d.y, size * 1.5);
}
vec3 aurora(vec2 p) {
  p = floor(p / 3.0) * 3.0;
  float x = p.x / SIZE.x;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float sway = noise(vec2(x * 2.6 + k * 7.3 + t * 0.035, t * 0.05 + k)) - 0.5;
    float fold = x + sway * 0.35;
    float foot = HORIZON * (0.52 + 0.14 * k) + sway * 260.0;
    float ray = 0.6 * noise(vec2(fold * 34.0 + k * 11.0, t * 0.22)) + 0.4 * noise(vec2(fold * 110.0, t * 0.4 + k));
    float height = (foot - p.y) / (150.0 + 260.0 * ray);
    float veil = smoothstep(0.0, 0.07, height) * exp(-height * 2.4);
    float patches = smoothstep(0.25, 0.75, noise(vec2(x * 2.2 - t * 0.03 + k * 5.0, t * 0.04 + k * 3.0)));
    vec3 tint = mix(vec3(0.18, 0.9, 0.56), vec3(0.45, 0.28, 0.85), clamp(height * 0.95, 0.0, 1.0));
    sum += tint * veil * (0.3 + 0.7 * ray) * patches;
  }
  return sum * 0.62;
}
vec3 fireflies(vec2 p) {
  vec2 q = floor(p / 3.0) * 3.0 + 1.5;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 26; i++) {
    float k = float(i);
    float a = hash(vec2(k, 1.0));
    float b = hash(vec2(k, 2.0));
    vec2 at = vec2(60.0 + 1420.0 * a, 500.0 + 430.0 * b);
    at += vec2(sin(t * (0.16 + 0.2 * b) + k) * 70.0 + sin(t * 0.7 + k * 3.0) * 12.0,
               cos(t * (0.13 + 0.2 * a) + k * 2.0) * 42.0 + sin(t * 0.9 + k) * 8.0);
    at = floor(at / 3.0) * 3.0 + 1.5;
    float glow = smoothstep(-0.1, 0.8, sin(t * (0.7 + 0.8 * a) + k * 5.0));
    vec2 d = abs(q - at);
    float core = step(max(d.x, d.y), 3.0) * step(d.x + d.y, 4.0);
    sum += (vec3(1.0, 1.0, 0.55) * core + vec3(0.55, 0.72, 0.18) * 0.5 * exp(-length(q - at) / 15.0)) * glow;
  }
  return sum;
}

void main() {
  vec2 p = floor(uv * SIZE) + 0.5;
  vec4 m = texture2D(mask, uv);
  vec3 col = art3(p);
  ${body}
  // 등불은 촛불처럼 조금씩 흔들린다.
  float flame = noise(vec2(t * 2.4, floor(p.x / 220.0))) - 0.5 + 0.5 * (noise(vec2(t * 7.0, 3.0)) - 0.5);
  col *= 1.0 + m.b * flame * 0.3;
  gl_FragColor = vec4(col, 1.0);
}`;
}
