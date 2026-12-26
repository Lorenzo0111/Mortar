import * as THREE from "three";
import { HALF, noise, SEA, SIDE } from "./terrain.js";

export const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// hour, zenith, horizon, light colour, light strength, ambient
const SKY = [
  [0, "#070b24", "#1a2350", "#9db2ff", 1.0, 0.75],
  [4.8, "#141a48", "#4a3f74", "#9db2ff", 0.9, 0.8],
  [6.4, "#5b7cc4", "#ffb08a", "#ffb47e", 3.2, 1.5],
  [9, "#4a90e2", "#c4e2f7", "#fff0d6", 4.6, 2.3],
  [15.5, "#4a90e2", "#c4e2f7", "#fff0d6", 4.6, 2.3],
  [17.8, "#5073bd", "#ffb27c", "#ff9f5a", 4.2, 1.6],
  [19.2, "#2c2a68", "#d9708d", "#ff8a6a", 1.6, 1.2],
  [20.6, "#0b1032", "#262e5c", "#9db2ff", 1.0, 0.8],
  [24, "#070b24", "#1a2350", "#9db2ff", 1.0, 0.75],
];

const VERTEX_HEAD = `
attribute vec4 tile;
attribute vec4 lit;
attribute vec4 tint;
uniform float uTime;
uniform float uRise;
varying vec2 vTile;
varying vec4 vLit;
varying vec3 vTint;
flat varying float vLayer;`;
// Plants sway; a rebuilt building drops in layer by layer.
const VERTEX_BODY = `
vTile = tile.xy / 4096.0;
vLayer = tile.z;
vLit = lit;
vTint = pow(tint.rgb, vec3(2.2));
transformed.xz += tint.a * vec2(sin(uTime * 1.6 + position.x * 0.7 + position.y), cos(uTime * 1.3 + position.z * 0.8)) * 0.045;
float rise = clamp((uRise - tile.w) * 0.5, 0.0, 1.0);
transformed.y += (1.0 - rise) * (1.0 - rise) * 5.0;
if (rise <= 0.0) transformed = vec3(0.0, -500.0, 0.0);`;
const FRAGMENT_HEAD = `
precision highp sampler2DArray;
uniform sampler2DArray uTiles;
uniform vec4 uFilm;
uniform float uNight;
uniform float uTime;
varying vec2 vTile;
varying vec4 vLit;
varying vec3 vTint;
flat varying float vLayer;
vec4 tileColor() {
  float layer = vLayer;
  if (layer == uFilm.x) layer += mod(floor(uTime * 10.0), uFilm.y);
  if (layer == uFilm.z) layer += mod(floor(uTime * 8.0), uFilm.w);
  return texture(uTiles, vec3(vTile, layer));
}`;

// A plant's shadow would only darken the plant itself.
const NO_PLANTS = "if (lit.a > 0.002 && lit.a < 0.01) transformed = vec3(0.0, -500.0, 0.0);";

export function createScene(host, tiles, meta) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.55;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 170, 900);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 2200);

  const texture = new THREE.DataArrayTexture(tiles, 16, 16, tiles.length / 1024);
  Object.assign(texture, { magFilter: THREE.NearestFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()), needsUpdate: true });
  const shared = {
    uTiles: { value: texture }, uTime: { value: 0 }, uNight: { value: 0 },
    uFilm: { value: new THREE.Vector4(meta.water[0], meta.water[1], meta.lava[0], meta.lava[1]) },
  };

  /** The materials for one group of meshes; `rise` is the layer it has been built up to. */
  const materials = (rise) => {
    const uniforms = { ...shared, uRise: rise };
    const patch = (cutoff) => (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>${VERTEX_HEAD}`).replace("#include <begin_vertex>", `#include <begin_vertex>${VERTEX_BODY}`);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>${FRAGMENT_HEAD}`)
        .replace("#include <map_fragment>", `vec4 t = tileColor();\n${cutoff ? `if (t.a < ${cutoff}) discard;` : ""}\ndiffuseColor.rgb *= t.rgb * vTint;\n${cutoff !== 0.02 ? "" : "diffuseColor.a = max(t.a, 0.35);"}`)
        // Plants are lit from above on both sides.
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nif (vLit.a > 0.002 && vLit.a < 0.01) normal = normalize(vNormal);")
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          float open = vLit.g * vLit.g;
          reflectedLight.indirectDiffuse *= vLit.r * (0.07 + 0.93 * open);
          reflectedLight.directDiffuse *= mix(vLit.r, 1.0, 0.45) * smoothstep(0.25, 0.75, vLit.g);
          float lamp = vLit.b * vLit.b * (0.35 + 0.65 * vLit.b);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.62, 0.3) * lamp * vLit.r * (0.35 + 1.5 * uNight);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vLit.a * (0.3 + 2.2 * uNight);`);
    };
    const solid = new THREE.MeshLambertMaterial();
    solid.onBeforeCompile = patch(0); // without discard the GPU can skip hidden faces early
    const cut = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    cut.onBeforeCompile = patch(0.4);
    const soft = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
    soft.onBeforeCompile = patch(0.02);
    const shadow = (holes) => (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>${VERTEX_HEAD}`).replace("#include <begin_vertex>", `#include <begin_vertex>${VERTEX_BODY}${holes ? NO_PLANTS : ""}`);
      if (holes) s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>${FRAGMENT_HEAD}`).replace("#include <map_fragment>", "if (tileColor().a < 0.4) discard;");
    };
    const [solidDepth, cutDepth] = [false, true].map((holes) => {
      const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
      m.onBeforeCompile = shadow(holes);
      m.customProgramCacheKey = () => `blocks-depth-${holes}`;
      return m;
    });
    cut.customProgramCacheKey = () => "blocks-cut";
    solid.customProgramCacheKey = () => "blocks";
    soft.customProgramCacheKey = () => "blocks-soft";
    solid.shadowSide = cut.shadowSide = THREE.DoubleSide;
    return { solid, cut, soft, solidDepth, cutDepth, rise };
  };
  const still = materials({ value: 999 });
  const moving = materials({ value: 999 });

  let index = new Uint32Array(0);
  const indexFor = (quads) => {
    if (index.length < quads * 6) {
      index = new Uint32Array(quads * 6);
      for (let i = 0; i < quads; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    return new THREE.BufferAttribute(index.slice(0, quads * 6), 1);
  };
  const groups = new Map();
  /** Puts a part of the world (a build, or a chunk of land) on screen, in place of its previous version. */
  function put({ name, solid, cut, soft }, fresh = false) {
    const old = groups.get(name) ?? [];
    const set = fresh ? moving : still;
    const meshes = [[solid, set.solid, set.solidDepth], [cut, set.cut, set.cutDepth], [soft, set.soft]].filter(([d]) => d.quads).map(([d, material, depth]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 4, true));
      g.setAttribute("tile", new THREE.BufferAttribute(d.tile, 4));
      g.setAttribute("lit", new THREE.BufferAttribute(d.lit, 4, true));
      g.setAttribute("tint", new THREE.BufferAttribute(d.tint, 4, true));
      g.setIndex(indexFor(d.quads));
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = d !== soft;
      mesh.receiveShadow = true;
      if (depth) mesh.customDepthMaterial = depth;
      return mesh;
    });
    scene.add(...meshes);
    for (const m of old) {
      scene.remove(m);
      m.geometry.dispose();
    }
    groups.set(name, meshes);
    renderer.shadowMap.needsUpdate = true;
  }

  // ---- Sky ----
  const sky = { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() } };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: sky,
      vertexShader: "varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 uTop; uniform vec3 uLow; varying float h; void main() { gl_FragColor = vec4(mix(uLow, uTop, smoothstep(0.0, 0.42, h)), 1.0);\n#include <colorspace_fragment>\n}",
    }),
  );
  dome.renderOrder = -3;
  const heavens = new THREE.Group();
  heavens.add(dome);
  const starAt = [];
  for (let i = 0; i < 900; i++) {
    const a = noise(i, 1, 2) * Math.PI * 2;
    const y = 0.04 + noise(i, 3, 4) * 0.9;
    const r = Math.sqrt(1 - y * y);
    starAt.push(Math.cos(a) * r * 1900, y * 1900, Math.sin(a) * r * 1900);
  }
  const stars = new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false, toneMapped: false });
  const starPoints = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starAt, 3)), stars);
  starPoints.renderOrder = -2;
  heavens.add(starPoints);
  // A square sun and moon, of course.
  const orb = (size, paint) => {
    const n = 16;
    const px = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) px.set(paint(i % n, Math.floor(i / n)), i * 4);
    const map = new THREE.DataTexture(px, n, n);
    Object.assign(map, { magFilter: THREE.NearestFilter, colorSpace: THREE.SRGBColorSpace, needsUpdate: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
    mesh.renderOrder = -1;
    heavens.add(mesh);
    return mesh;
  };
  const sunDisc = orb(300, (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return d < 4 ? [255, 252, 224, 255] : [255, 214, 120, Math.max(0, 90 - (d - 4) * 26)];
  });
  const moonDisc = orb(210, (x, y) => (Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) > 4 ? [160, 180, 255, 18] : noise(x >> 1, 40, y >> 1) > 0.68 ? [176, 186, 214, 255] : [226, 232, 248, 255]));
  scene.add(heavens);

  const cells = [];
  for (let i = -46; i < 46; i++) for (let j = -46; j < 46; j++) {
    const n = (a, s) => noise(Math.floor((i + 100) / a), s, Math.floor((j + 100) / a));
    if (n(5, 50) * 0.55 + n(2, 51) * 0.3 + n(1, 52) * 0.15 > 0.66) cells.push([i, j]);
  }
  const cloudMaterial = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.88 });
  const clouds = new THREE.InstancedMesh(new THREE.BoxGeometry(14, 5, 14), cloudMaterial, cells.length);
  cells.forEach(([i, j], k) => clouds.setMatrixAt(k, new THREE.Matrix4().makeTranslation(i * 14, 128, j * 14)));
  scene.add(clouds);

  // ---- Sea ----
  const seaUniforms = { ...shared, ...sky, uShore: { value: null }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() }, uAmbient: { value: 1 } };
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: seaUniforms, transparent: true, depthWrite: false,
      vertexShader: "varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }",
      fragmentShader: `
        precision highp sampler2DArray;
        uniform sampler2DArray uTiles; uniform sampler2D uShore; uniform vec4 uFilm; uniform float uTime; uniform float uAmbient;
        uniform vec3 uTop; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunColor;
        varying vec3 vWorld;
        void main() {
          vec3 view = cameraPosition - vWorld;
          float far = length(view);
          view /= far;
          vec2 p = vWorld.xz;
          vec2 uv = (p + ${HALF}.0) / ${SIDE}.0;
          float d = uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ? -40.0 : texture2D(uShore, uv).r;
          float deep = smoothstep(0.0, 1.0, -d / 17.0);
          float grain = texture(uTiles, vec3(fract(p), uFilm.x + mod(floor(uTime * 10.0), uFilm.y))).r;
          vec2 q = floor(p * 4.0) / 4.0;
          vec2 slope = vec2(sin(q.x * 0.9 + q.y * 0.5 + uTime * 1.1) + sin(q.x * 0.33 - q.y * 0.71 + uTime * 0.7), sin(q.y * 1.1 - q.x * 0.4 + uTime * 0.9) + sin(q.y * 0.41 + q.x * 0.6 - uTime * 0.8));
          slope *= 0.035 * (1.0 - smoothstep(50.0, 260.0, far)); // far waves are smaller than a pixel
          vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
          vec3 r = reflect(-view, n);
          float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(view, n), 0.0), 5.0);
          vec3 body = mix(vec3(0.06, 0.36, 0.52), vec3(0.015, 0.09, 0.24), deep) * (0.55 + 0.9 * grain) * (uAmbient * 0.42 + uSunColor * 0.12);
          vec3 color = mix(body, mix(uLow, uTop, smoothstep(0.0, 0.42, abs(r.y))), fresnel * 0.85);
          float glint = pow(max(dot(r, uSun), 0.0), 220.0);
          color += uSunColor * glint * 0.8;
          float foam = smoothstep(0.9, 0.2, abs(d + 0.4 + 0.5 * sin(uTime * 0.8 + p.x * 0.3 + p.y * 0.2))) * step(0.45, grain);
          color = mix(color, vec3(0.8, 0.9, 0.95) * uAmbient * 0.4, foam * 0.35);
          float mist = smoothstep(260.0, 1300.0, far);
          gl_FragColor = vec4(mix(color, uLow, mist), max(mix(0.5, 1.0, deep), max(fresnel, mist)));
          #include <colorspace_fragment>
        }`,
    }),
  );
  sea.position.y = SEA + 0.875;
  sea.renderOrder = -1;
  scene.add(sea);
  function setShore(data) {
    const map = new THREE.DataTexture(data, SIDE, SIDE, THREE.RedFormat, THREE.FloatType);
    // Half floats can be smoothed everywhere; full floats can't on some phones.
    const half = new Uint16Array(data.length).map((_, i) => THREE.DataUtils.toHalfFloat(data[i]));
    Object.assign(map, { image: { data: half, width: SIDE, height: SIDE }, type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
    seaUniforms.uShore.value = map;
  }

  // ---- Light ----
  const ambient = new THREE.HemisphereLight(0xffffff, 0x8a7f86, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(Math.min(innerWidth, innerHeight) < 700 ? 2048 : 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  Object.assign(sun.shadow.camera, { near: 10, far: 620 });
  scene.add(ambient, sun, sun.target);
  const sunWay = new THREE.Vector3();
  const [a, b] = [new THREE.Color(), new THREE.Color()];
  const focus = { at: new THREE.Vector3(), size: 124 };
  // Drawing the shadows costs as much as drawing the island, so while the sun moves they follow in small steps.
  const drawn = { way: new THREE.Vector3(), at: -1e9, due: false };
  function shadows(now) {
    if (now - drawn.at < 90 || !(drawn.due || drawn.way.dot(sunWay) < 0.99994)) return;
    drawn.at = now;
    aim();
  }
  function aim() {
    drawn.way.copy(sunWay);
    drawn.due = false;
    sun.target.position.copy(focus.at);
    sun.target.updateMatrixWorld();
    sun.position.copy(sunWay).multiplyScalar(300).add(focus.at);
    Object.assign(sun.shadow.camera, { left: -focus.size, right: focus.size, top: focus.size, bottom: -focus.size });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }
  /** Spends the shadow's resolution on one place, or on the whole island. */
  function focusShadow(center, size) {
    focus.at.copy(center);
    focus.size = size;
    aim();
  }

  // The lighthouse beam: two cones, brightest at the lamp and gone at the far end.
  const beam = new THREE.Group();
  const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xffe2a8, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  for (const s of [1, -1]) {
    const g = new THREE.ConeGeometry(4.5, 130, 24, 12, true);
    const y = g.getAttribute("position");
    const fade = [];
    for (let i = 0; i < y.count; i++) fade.push(...Array(3).fill(((y.getY(i) + 65) / 130) ** 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(fade, 3));
    beam.add(new THREE.Mesh(g.rotateZ((s * Math.PI) / 2).translate(s * 65, 0, 0), beamMaterial));
  }
  scene.add(beam);

  function setTime(h) {
    let i = 1;
    while (SKY[i][0] < h) i++;
    const [p, q] = [SKY[i - 1], SKY[i]];
    const t = (h - p[0]) / (q[0] - p[0]);
    const mix = (k, out) => out.copy(a.set(p[k]).lerp(b.set(q[k]), t));
    mix(1, sky.uTop.value);
    mix(2, sky.uLow.value);
    scene.fog.color.copy(sky.uLow.value);
    mix(3, sun.color);
    sun.intensity = p[4] + (q[4] - p[4]) * t;
    ambient.intensity = p[5] + (q[5] - p[5]) * t;
    ambient.color.copy(sky.uLow.value).lerp(a.set("#ffffff"), 0.55);
    const night = 1 - smooth(4.8, 6.4, h) + smooth(17.9, 19.8, h);
    shared.uNight.value = night;
    stars.opacity = Math.max(0, night * 1.4 - 0.5);
    beamMaterial.opacity = 0.16 * night;
    beam.visible = night > 0.02 && beam.userData.on !== false;
    // The sun crosses from east to west, tilted south so fronts catch the light; the moon stays up all night.
    const turn = ((h - 5.4) / 14.2) * Math.PI;
    const day = h > 5.4 && h < 19.6;
    const angle = day ? Math.min(0.94, Math.max(0.06, (h - 5.4) / 14.2)) * Math.PI : 1.1;
    sunWay.set(Math.cos(angle) * (day ? 1 : -1), Math.sin(angle) * 0.83 + 0.11, 0.57).normalize();
    // Discs sit opposite the camera's usual side of the sky, low enough to be seen over the island.
    const show = (disc, x, y, z) => {
      disc.position.set(x, y, z).normalize().multiplyScalar(1850);
      disc.lookAt(heavens.position);
    };
    show(sunDisc, Math.cos(turn), Math.sin(turn) * 0.75, -0.9);
    show(moonDisc, 0.35, 0.36, -0.9);
    moonDisc.material.opacity = smooth(0.3, 1, night);
    sunDisc.visible = Math.sin(turn) > -0.15;
    seaUniforms.uSun.value.copy(day ? sunDisc.position : moonDisc.position).normalize();
    seaUniforms.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity * 0.3);
    seaUniforms.uAmbient.value = ambient.intensity;
  }

  function resize(w, h) {
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /** Fewer pixels for computers that can't keep up. Returns false once there is nothing left to give. */
  function coarser() {
    const ratio = renderer.getPixelRatio();
    if (ratio <= 1) return false;
    renderer.setPixelRatio(Math.max(1, ratio - 0.25));
    return true;
  }

  function render(now) {
    shadows(now);
    shared.uTime.value = now / 1000;
    clouds.position.x = ((now / 1000) * 0.6) % 140;
    beam.rotation.y = now * 0.0005;
    heavens.position.copy(camera.position).setY(0);
    renderer.render(scene, camera);
    return drawn.due || drawn.way.dot(sunWay) < 0.99994; // shadows still to catch up
  }

  return { renderer, scene, camera, put, setTime, setShore, focusShadow, resize, coarser, render, beam, rise: moving.rise, touchShadows: () => (drawn.due = true) };
}
