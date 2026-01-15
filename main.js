import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const MODEL_URL = "./F22Raptor.glb";

const app = document.getElementById("app");
const panel = document.getElementById("panel");
const panelTitle = document.getElementById("panelTitle");
const panelBody = document.getElementById("panelBody");
document.getElementById("panelClose").onclick = () => (panel.style.display = "none");

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.01, 100);
camera.position.set(2.8, 1.6, 3.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x223355, 1.0));
const dir = new THREE.DirectionalLight(0xffffff, 1.2);
dir.position.set(3, 4, 2);
scene.add(dir);

// Ground reference (optional)
const grid = new THREE.GridHelper(10, 40, 0x223355, 0x223355);
grid.position.y = -1.0;
grid.material.transparent = true;
grid.material.opacity = 0.25;
scene.add(grid);

let modelRoot = null;
const hotspotGroup = new THREE.Group();
scene.add(hotspotGroup);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function showPanel(title, body) {
  panelTitle.textContent = title;
  panelBody.textContent = body;
  panel.style.display = "block";
}

function makeMarker(color = 0x2d6cff) {
  const geo = new THREE.SphereGeometry(0.035, 18, 18);
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 });
  return new THREE.Mesh(geo, mat);
}

// A hotspot is: visible marker + invisible touch volume collider
function addHotspot({ id, title, body, position, radius = 0.12, color }) {
  const marker = makeMarker(color);
  marker.position.copy(position);
  marker.userData = { type: "hotspot", id, title, body };

  const colliderGeo = new THREE.SphereGeometry(radius, 16, 16);
  const colliderMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0 });
  const collider = new THREE.Mesh(colliderGeo, colliderMat);
  collider.position.copy(position);
  collider.userData = { type: "hotspot", id, title, body };

  hotspotGroup.add(marker);
  hotspotGroup.add(collider);
}

// Build 3 hotspots in relative positions based on the model bounding box.
// This makes it robust even if the model scale or orientation changes.
function createDemoHotspotsFromBounds(object3d) {
  // Compute bounds in current space.
  const box = new THREE.Box3().setFromObject(object3d);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Place relative to center. Y = up in glTF.
  const top = center.clone().add(new THREE.Vector3(0, size.y * 0.55, 0));
  const bottom = center.clone().add(new THREE.Vector3(0, -size.y * 0.55, 0));
  const side = center.clone().add(new THREE.Vector3(size.x * 0.55, size.y * 0.10, size.z * 0.05));

  addHotspot({
    id: "top",
    title: "Top Surface",
    body: "Example hotspot on the top of the model. Tap targets like this to open related data (maintenance, specs, annotations, etc.).",
    position: top,
    color: 0x2d6cff
  });

  addHotspot({
    id: "bottom",
    title: "Underside",
    body: "Example hotspot on the underside. In a real build, you might toggle an underside view or show systems data.",
    position: bottom,
    color: 0x00c2a8
  });

  addHotspot({
    id: "side",
    title: "Side / Wing Area",
    body: "Example hotspot on the side. You can add as many as you want and bind them to any content panel.",
    position: side,
    color: 0xffb000
  });
}

function frameObject(object3d) {
  const box = new THREE.Box3().setFromObject(object3d);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Center it.
  object3d.position.sub(center);

  // Recompute after centering.
  const box2 = new THREE.Box3().setFromObject(object3d);
  const size2 = new THREE.Vector3();
  box2.getSize(size2);

  // Scale to a nice size in view.
  const maxDim = Math.max(size2.x, size2.y, size2.z);
  const scale = 2.2 / maxDim; // Target ~2.2 units.
  object3d.scale.setScalar(scale);

  controls.target.set(0, 0, 0);
  controls.update();

  // Adjust camera distance.
  camera.position.set(2.8, 1.6, 3.2);
  camera.near = 0.01;
  camera.far = 200;
  camera.updateProjectionMatrix();
}

async function loadModel() {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(MODEL_URL);
  modelRoot = gltf.scene;

  // Improve material look a bit.
  modelRoot.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      // Make sure glTF textures render correctly.
      if (o.material) o.material.needsUpdate = true;
    }
  });

  scene.add(modelRoot);

  // Fit + scale, then create hotspots based on bounds.
  frameObject(modelRoot);
  createDemoHotspotsFromBounds(modelRoot);

  console.log("Model loaded. Tip: tap the model to log hit points.");
}

function setPointerFromEvent(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
  pointer.set(x, y);
}

function onPointerDown(ev) {
  setPointerFromEvent(ev);

  // First: try hotspot hits.
  raycaster.setFromCamera(pointer, camera);
  const hotspotHits = raycaster.intersectObjects(hotspotGroup.children, true);
  if (hotspotHits.length) {
    const hit = hotspotHits[0].object;
    const { title, body } = hit.userData;
    showPanel(title, body);
    return;
  }

  // Otherwise: intersect model to get a 3D point (useful for mapping).
  if (modelRoot) {
    const modelHits = raycaster.intersectObject(modelRoot, true);
    if (modelHits.length) {
      const p = modelHits[0].point.clone();
      console.log("Model hit point (world):", { x: p.x, y: p.y, z: p.z });
      // If you want: showPanel("Hit point", JSON.stringify(p, null, 2));
    }
  }
}

renderer.domElement.addEventListener("pointerdown", onPointerDown, { passive: true });

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

loadModel().catch(console.error);
animate();
