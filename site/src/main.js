import * as THREE from "three";
import { PLACES } from "./places.js";
import { createScene, smooth } from "./scene.js";
import { FLOOR } from "./terrain.js";

const $ = (id) => document.getElementById(id);
const base = new URL("./generated/", document.baseURI).href;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const title = (name) => name[0].toUpperCase() + name.slice(1).replaceAll("-", " ");

// The flight: where the camera stands and what it looks at, one stop per section.
const STOPS = [
  { eye: [92, 72, 172], at: [-20, 20, 0] },
  { eye: [30, 21, 40], at: [-13, 4, 2] },
  { eye: [-4, 36, 0], at: [-42, 4, -40] },
  { eye: [98, 20, 74], at: [62, 13, 32] },
  { eye: [-26, 17, 72], at: [-48, 8, 33] },
  { eye: [50, 34, 134], at: [-4, 4, 20] },
];

// ---- The worker that owns the world ----
let worker = null;
let scene = null;
let info = null;
let boxes = {};
const edits = {};
let jobs = 0;
const waiting = new Map();
/** Sends a job; an endless loop in someone's build ends the worker, not the page. */
function ask(type, data = {}, limit = 12000) {
  const id = ++jobs;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.clear();
      worker.terminate();
      boot();
      reject(new Error("This build takes too long. Check for a loop that never ends."));
    }, limit);
    waiting.set(id, { type, resolve, reject, timer });
    worker.postMessage({ type, id, ...data });
  });
}
const settle = (id, how, value) => {
  // Older edits that were skipped in favour of this one are over too.
  for (const [k, w] of waiting) if (k === id || (k < id && w.type === "edit")) {
    clearTimeout(w.timer);
    waiting.delete(k);
    if (k === id) w[how](value);
    else w.resolve(null);
  }
};
function boot() {
  worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.type === "world") return void show(data);
    if (data.type === "failed") return data.id ? settle(data.id, "reject", new Error(data.message)) : fail(new Error(data.message));
    if (data.type === "edited") {
      boxes = data.boxes;
      const slow = performance.now() - lastEdit > 900 && !still.matches;
      lastEdit = performance.now();
      for (const m of data.meshes) scene.put(m, !m.name.startsWith("land "));
      scene.rise.value = slow ? boxes[data.name][1] + FLOOR : 999;
      riseTo = boxes[data.name][4] + FLOOR + 3;
      if (data.name === "lighthouse") scene.beam.userData.on = scene.beam.visible = false;
      wake();
    }
    settle(data.id, "resolve", data);
  };
  worker.onerror = (e) => fail(new Error(e.message));
  worker.postMessage({ type: "start", base, edits });
}
let lastEdit = -1e9;
let riseTo = 0;
const fail = (err) => {
  console.warn("The island could not be drawn:", err);
  $("loading").textContent = "The 3D island didn’t load. Everything below still works, or reload to try again.";
  document.querySelector(".clock").hidden = true;
};

const tiles = fetch(`${base}tiles.bin`).then(async (r) => {
  if (!r.ok) throw new Error(`tiles.bin: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
});
async function show(data) {
  try {
    boxes = data.boxes;
    info = data.info;
    scene ??= createScene($("world"), await tiles, data);
    scene.setShore(data.shore);
    for (const m of data.meshes) scene.put(m);
    if (!started) start();
    wake();
  } catch (err) {
    fail(err);
  }
}

// ---- Camera, clock and drawing ----
let width = document.documentElement.clientWidth;
const wide = () => width;
let started = false;
let resize = () => {};
let ownTime = null;
let shownTime = -1;
const sections = [...document.querySelectorAll("main section")];
let tops = [];
let deskWidth = 0;
/** Scroll position in stops: a stop holds while its section is centred. */
const progress = () => {
  let i = 0;
  while (i < tops.length - 2 && scrollY >= tops[i + 1]) i++;
  return Math.min(tops.length - 1, i + smooth(0.12, 0.92, (scrollY - tops[i]) / (tops[i + 1] - tops[i])));
};
const eyes = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s.eye)), false, "centripetal");
const ats = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s.at)), false, "centripetal");
let at = 0;
const pointer = new THREE.Vector2();
const lean = new THREE.Vector2();
const [eye, look, orbitEye] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** Editing: the camera circles one building. `k` goes from 0 (the tour) to 1 (close up). */
const orbit = { name: null, k: 0, yaw: 0.6, pitch: 0.42, zoom: 1, center: new THREE.Vector3(), reach: 20, goal: new THREE.Vector3(), goalReach: 20 };
const frameBuild = () => {
  const [x0, y0, z0, x1, y1, z1] = boxes[orbit.name];
  orbit.goal.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  orbit.goalReach = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
};

let frame = 0;
let last = 0;
const wake = () => (frame ||= requestAnimationFrame(draw));
let touched = 0;
let [slow, timed] = [0, 0];
/** Lowers the resolution when moving stays under about 45 frames a second. */
function pace(ms, moving) {
  if (!moving || ms > 120) return void ([slow, timed] = [0, 0]);
  slow += ms;
  if (++timed < 30) return;
  if (slow / timed > 22) scene.coarser();
  [slow, timed] = [0, 0];
}
function draw(now) {
  frame = 0;
  if (!started) return;
  // At rest only plants, water and clouds move: half the frames do.
  const moving = now - touched < 400 || scene.rise.value < riseTo || at !== progress() || lean.distanceTo(pointer) > 0.004 || (orbit.name ? orbit.k < 1 || orbit.center.distanceTo(orbit.goal) > 0.02 : orbit.k > 0);
  if (!moving && now - last < 30) return void (still.matches || document.hidden || wake());
  pace(now - last, moving);
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  const ease = (speed) => (still.matches ? 1 : 1 - Math.exp(-dt * speed));
  const { camera } = scene;
  const small = wide() < 700;

  const goal = progress();
  at += (goal - at) * ease(5);
  if (Math.abs(goal - at) < 0.0005) at = goal;
  lean.lerp(pointer, ease(3));
  const u = at / (STOPS.length - 1);
  eyes.getPoint(u, eye);
  ats.getPoint(u, look);
  // Tall screens see less to the sides, so stand further back.
  const opening = Math.max(0, 1 - at);
  const back = Math.max(1, 1.25 / Math.max(0.55 + 0.2 * opening, camera.aspect));
  eye.sub(look).multiplyScalar(back).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -lean.x * 0.12).add(look);
  eye.y += lean.y * 3;

  orbit.k += ((orbit.name ? 1 : 0) - orbit.k) * ease(3.2);
  if (Math.abs((orbit.name ? 1 : 0) - orbit.k) < 0.001) orbit.k = orbit.name ? 1 : 0;
  const k = orbit.k;
  let [dx, dy] = [0, small ? 0.17 - 0.3 * opening : 0];
  if (k > 0) {
    if (orbit.name) frameBuild();
    orbit.center.lerp(orbit.goal, ease(4));
    orbit.reach += (orbit.goalReach - orbit.reach) * ease(4);
    const view = small ? Math.min(0.42, camera.aspect) : Math.min(1, camera.aspect * 0.56); // on phones the island shows above the editor
    const distance = ((orbit.reach * 1.08) / Math.tan(((camera.fov / 2) * Math.PI) / 180) / view) * orbit.zoom;
    orbitEye.set(Math.sin(orbit.yaw) * Math.cos(orbit.pitch), Math.sin(orbit.pitch), Math.cos(orbit.yaw) * Math.cos(orbit.pitch)).multiplyScalar(distance).add(orbit.center);
    eye.lerp(orbitEye, k);
    eye.y += Math.sin(k * Math.PI) * 14;
    look.lerp(orbit.center, k);
    dx = (small ? 0 : -deskWidth / 2 / wide()) * k;
    dy = dy * (1 - k) + (small ? 0.3 : 0) * k;
  }
  if (dx || dy) camera.setViewOffset(wide(), innerHeight, dx * wide(), dy * innerHeight, wide(), innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
  camera.position.copy(eye);
  camera.lookAt(look);

  if (scene.rise.value < riseTo) {
    scene.rise.value += dt * Math.max(26, (riseTo - 8) * 1.3);
    scene.touchShadows();
    if (scene.rise.value >= riseTo) scene.rise.value = 999;
  }
  const time = ownTime ?? (17.2 + u * 13.6) % 24;
  if (Math.abs(time - shownTime) > 0.02) setClock(time);
  const behind = scene.render(now);
  if (behind || (!still.matches && !document.hidden)) wake();
}
function setClock(time) {
  shownTime = time;
  scene.setTime(time);
  $("time").value = time;
  const minutes = Math.round((time % 24) * 60) % 1440;
  $("hour").textContent = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
$("time").addEventListener("input", (ev) => {
  ownTime = Number(ev.target.value);
  touched = performance.now();
  wake();
});

function start() {
  started = true;
  $("loading").hidden = true;
  const { renderer, camera, beam } = scene;
  beam.position.set(PLACES.lighthouse[0] + 6.5, 21.5, PLACES.lighthouse[1] + 6.5);
  scene.focusShadow(new THREE.Vector3(0, 0, 0), 124);
  resize = () => {
    width = document.documentElement.clientWidth;
    tops = sections.map((s) => s.offsetTop);
    deskWidth = $("desk").offsetWidth;
    scene.resize(width, innerHeight);
    wake();
  };
  addEventListener("resize", resize);
  document.fonts?.ready.then(resize); // the real fonts change the sections' heights
  addEventListener("scroll", () => {
    touched = performance.now();
    wake();
  }, { passive: true });
  document.addEventListener("visibilitychange", wake);
  resize();
  at = progress();

  // Any building opens in the editor.
  const ray = new THREE.Raycaster();
  const [box, spot] = [new THREE.Box3(), new THREE.Vector3()];
  const hit = (ev) => {
    ray.setFromCamera(new THREE.Vector2((ev.clientX / wide()) * 2 - 1, 1 - (ev.clientY / innerHeight) * 2), camera);
    let [name, near] = [null, Infinity];
    for (const [n, b] of Object.entries(boxes)) {
      box.min.fromArray(b, 0);
      box.max.fromArray(b, 3);
      const d = ray.ray.intersectBox(box, spot)?.distanceTo(camera.position);
      if (d < near) [name, near] = [n, d];
    }
    return name;
  };
  const canvas = renderer.domElement;
  const tip = $("tip");
  const fingers = new Map();
  let [moved, pinch] = [0, 0];
  canvas.addEventListener("pointerdown", (ev) => {
    moved = 0;
    fingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (orbit.name) canvas.setPointerCapture(ev.pointerId);
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, (ev) => {
    fingers.delete(ev.pointerId);
    pinch = 0;
  });
  canvas.addEventListener("pointermove", (ev) => {
    const from = fingers.get(ev.pointerId);
    if (!from) return;
    touched = performance.now();
    moved += Math.abs(ev.clientX - from[0]) + Math.abs(ev.clientY - from[1]);
    if (orbit.name && fingers.size === 1) {
      orbit.yaw -= (ev.clientX - from[0]) * 0.008;
      orbit.pitch = Math.max(0.06, Math.min(1.45, orbit.pitch + (ev.clientY - from[1]) * 0.006));
    }
    fingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (orbit.name && fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoom(pinch / gap);
      pinch = gap;
    }
    wake();
  });
  const zoom = (by) => {
    orbit.zoom = Math.max(0.45, Math.min(2.2, orbit.zoom * by));
    touched = performance.now();
    wake();
  };
  canvas.addEventListener("wheel", (ev) => {
    if (!orbit.name) return;
    ev.preventDefault();
    zoom(Math.exp(ev.deltaY * 0.0012));
  }, { passive: false });
  let checked = 0;
  addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse") return;
    pointer.set((ev.clientX / wide()) * 2 - 1, 1 - (ev.clientY / innerHeight) * 2);
    if (ev.target !== canvas || orbit.name) return void (tip.hidden = true);
    if (ev.timeStamp - checked < 60) return;
    checked = ev.timeStamp;
    const name = hit(ev);
    tip.hidden = !name;
    canvas.style.cursor = name ? "pointer" : "";
    if (name) {
      tip.textContent = `Edit the ${name.replaceAll("-", " ")}`;
      tip.style.transform = `translate(${Math.min(ev.clientX + 16, wide() - 260)}px, ${ev.clientY + 16}px)`;
    }
  });
  canvas.addEventListener("click", (ev) => {
    if (orbit.name || moved > 8) return;
    const name = hit(ev);
    if (name) open(name);
  });
}

// ---- Editing ----
let desk = null;
let returnTo = null;
async function open(name) {
  if (!info) return;
  if (!orbit.name) returnTo = document.activeElement;
  orbit.name = name;
  // Builds face south, so start in front of them.
  Object.assign(orbit, { zoom: 1, yaw: 0.62, pitch: 0.4 });
  frameBuild();
  if (orbit.k === 0) {
    orbit.center.copy(orbit.goal);
    orbit.reach = orbit.goalReach;
  }
  scene.focusShadow(orbit.goal.clone(), Math.max(44, orbit.goalReach * 2.2));
  document.documentElement.classList.add("editing");
  $("tip").hidden = true;
  $("desk").hidden = false;
  resize();
  $("which").value = name;
  wake();
  try {
    desk ??= await import("./editor.js").then(async (m) => m.createDesk({ base, tiles: await tiles, ask, info, edits, title }));
  } catch (err) {
    console.warn(err);
    $("report").textContent = "The editor didn’t load. Check your connection, then close it and try again.";
    return;
  }
  if (orbit.name === name) desk.open(name);
}
function close() {
  orbit.name = null;
  desk?.leave();
  scene.focusShadow(new THREE.Vector3(0, 0, 0), 124);
  document.documentElement.classList.remove("editing");
  resize();
  $("desk").hidden = true;
  returnTo?.focus?.({ preventScroll: true });
  wake();
}
for (const name of Object.keys(PLACES)) $("which").add(new Option(title(name), name));
$("which").addEventListener("change", (ev) => open(ev.target.value));
$("close").addEventListener("click", close);
addEventListener("keydown", (ev) => ev.key === "Escape" && orbit.name && !ev.defaultPrevented && close());
for (const b of document.querySelectorAll("[data-edit]")) b.addEventListener("click", () => open(b.dataset.edit));

boot();
