// Mortar web viewer: renders the mesh the server builds, maps hovered faces back to blocks and source lines.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const tip = $("tip");

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#16141f");
scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4356, 1.25));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(0.6, 1, 0.8);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const opaqueMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glassMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false });
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
  new THREE.LineBasicMaterial({ color: 0x2dd4bf }),
);
highlight.visible = false;
scene.add(highlight);

let model = null;
let meshes = [];
let grid = null;
let hidden = new Set();
let version = 0;
let framed = null;

const decode = (b64, Type) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
};

// Block colours are sRGB; three.js lights in linear space.
const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => HTML[c]);

function buildGeometry(data) {
  const positions = decode(data.positions, Float32Array);
  const colors = decode(data.colors, Uint8Array);
  const dirs = decode(data.dirs, Uint8Array);
  const nodes = decode(data.nodes, Int32Array);
  const quads = dirs.length;
  const normal = new Float32Array(quads * 12);
  const color = new Float32Array(quads * 12);
  for (let q = 0; q < quads; q++) {
    const n = NORMALS[dirs[q]];
    for (let v = 0; v < 4; v++) {
      normal.set(n, q * 12 + v * 3);
      color.set([lin(colors[q * 3]), lin(colors[q * 3 + 1]), lin(colors[q * 3 + 2])], q * 12 + v * 3);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  const c = new THREE.BufferAttribute(color, 3);
  geom.setAttribute("color", c);
  geom.userData = { quads, nodes };
  setIndex(geom);
  return geom;
}

/** Index buffer over every visible quad: toggled-off components are simply left out. */
function setIndex(geom) {
  const { quads, nodes } = geom.userData;
  const idx = [];
  for (let q = 0; q < quads; q++) {
    const node = nodes[q];
    if (node >= 0 && hidden.has(model.nodeGroup[node])) continue;
    const b = q * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geom.setIndex(idx);
}

function clearScene() {
  for (const m of meshes) {
    scene.remove(m);
    m.geometry.dispose();
  }
  meshes = [];
  if (grid) scene.remove(grid);
}

function frameView(view) {
  const [w, h, l] = model.size;
  const center = new THREE.Vector3(w / 2, h / 2, l / 2);
  const r = Math.hypot(w, h, l) * 1.45 + 6;
  const dirs = { iso: [1, 0.8, 1.2], front: [0, 0.15, 1], top: [0, 1, 0.0001] };
  const d = new THREE.Vector3(...dirs[view]).normalize().multiplyScalar(r);
  camera.position.copy(center).add(d);
  controls.target.copy(center);
  controls.update();
}

function rebuild(resetCamera) {
  clearScene();
  for (const [data, mat] of [[model.opaque, opaqueMat], [model.translucent, glassMat]]) {
    const mesh = new THREE.Mesh(buildGeometry(data), mat);
    scene.add(mesh);
    meshes.push(mesh);
  }
  const [w, , l] = model.size;
  grid = new THREE.GridHelper(Math.max(w, l) + 8, Math.max(w, l) + 8, 0x3a3346, 0x262233);
  grid.position.set(w / 2, 0, l / 2);
  grid.visible = gridOn;
  scene.add(grid);
  if (resetCamera) frameView("iso");
}

function renderPanel() {
  $("title").textContent = `${model.title} · Minecraft ${model.mc}`;
  const diags = $("diags");
  diags.innerHTML = "";
  for (const d of model.diagnostics) {
    const div = document.createElement("div");
    div.className = d.includes(" error: ") || d.startsWith("error:") ? "error" : "warning";
    div.textContent = d;
    diags.append(div);
  }
  $("diag-section").style.display = model.diagnostics.length ? "" : "none";
  if (!model.ok) return;
  const [w, h, l] = model.size;
  $("stats").innerHTML = `${w}×${h}×${l} <em>W×H×L</em><br>${model.stats ? model.stats.blocks : "?"} <em>blocks</em> · ${model.palette.length} <em>states</em><br>${model.quads} <em>quads</em>`;
  const groups = $("groups");
  groups.innerHTML = "";
  model.groups.forEach((g, i) => {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !hidden.has(i);
    box.addEventListener("change", () => {
      if (box.checked) hidden.delete(i);
      else hidden.add(i);
      for (const m of meshes) setIndex(m.geometry);
    });
    const span = document.createElement("span");
    span.textContent = g;
    span.title = g;
    label.append(box, span);
    groups.append(label);
  });
  $("marker-section").style.display = model.markers.length ? "" : "none";
  $("markers").innerHTML = model.markers.map((m) => `${esc(m.name)} <em>${m.pos.join(", ")}</em>`).join("<br>");
}

async function load() {
  const next = await (await fetch("/model.json")).json();
  const sizeChanged = !model || !next.size || !model.size || next.size.join() !== model.size.join();
  model = next;
  model.blockArr = model.blocks ? decode(model.blocks, Int32Array) : null;
  model.nodeArr = model.blockNodes ? decode(model.blockNodes, Int32Array) : null;
  $("failed").style.display = model.ok ? "none" : "flex";
  $("failed").firstChild.textContent = model.ok ? "" : `The build failed:\n\n${model.diagnostics.join("\n")}`;
  hidden = new Set([...hidden].filter((g) => model.ok && g < model.groups.length));
  renderPanel();
  if (model.ok) rebuild(sizeChanged || !framed);
  framed = true;
}

/** The block under a ray hit: step back from the surface along its normal. */
function blockAtHit(hit) {
  if (!model || !model.blockArr) return null;
  const n = hit.face.normal;
  const p = hit.point.clone().addScaledVector(n, -0.01);
  const [x, y, z] = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)];
  const [w, h, l] = model.size;
  if (x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= l) return null;
  const i = x + z * w + y * w * l;
  const pi = model.blockArr[i];
  if (pi < 0) return null;
  const node = model.nodeArr ? model.nodeArr[i] : -1;
  return { x, y, z, state: model.palette[pi], node: node >= 0 ? model.nodes[node] : null };
}

function describe(b, html) {
  const loc = b.node && b.node.loc;
  const link = loc && model.cwd ? `vscode://file/${encodeURI(`${model.cwd}/${loc}`)}` : null;
  return [
    `<div class="state">${esc(b.state)}</div>`,
    `<div class="loc">at ${b.x}, ${b.y}, ${b.z}</div>`,
    b.node ? `<div class="path">${esc(b.node.path)}</div>` : "",
    loc ? `<div class="loc">${html && link ? `<a href="${esc(link)}">${esc(loc)}</a>` : esc(loc)}</div>` : "",
  ].join("");
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(meshes, false)[0];
  return hit ? blockAtHit(hit) : null;
}

renderer.domElement.addEventListener("pointermove", (ev) => {
  const b = pick(ev);
  if (!b) {
    tip.style.display = "none";
    highlight.visible = false;
    return;
  }
  highlight.position.set(b.x + 0.5, b.y + 0.5, b.z + 0.5);
  highlight.visible = true;
  tip.innerHTML = describe(b, false);
  const r = stage.getBoundingClientRect();
  tip.style.left = `${ev.clientX - r.left + 16}px`;
  tip.style.top = `${ev.clientY - r.top + 16}px`;
  tip.style.display = "block";
});
renderer.domElement.addEventListener("pointerleave", () => {
  tip.style.display = "none";
  highlight.visible = false;
});
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (ev) => (downAt = [ev.clientX, ev.clientY]));
renderer.domElement.addEventListener("pointerup", (ev) => {
  if (!downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 4) return;
  const b = pick(ev);
  $("selected").innerHTML = b ? describe(b, true) : '<span class="stat"><em>Click a block</em></span>';
});

let gridOn = true;
$("grid-toggle").addEventListener("click", () => {
  gridOn = !gridOn;
  if (grid) grid.visible = gridOn;
});
for (const btn of document.querySelectorAll("[data-view]")) btn.addEventListener("click", () => model && model.ok && frameView(btn.dataset.view));

function resize() {
  const r = stage.getBoundingClientRect();
  renderer.setSize(r.width, r.height);
  camera.aspect = r.width / r.height;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

new EventSource("/events").onmessage = (ev) => {
  const v = Number(ev.data);
  if (v !== version) {
    version = v;
    load();
  }
};
