import * as THREE from "three/webgpu";
import { createTetMesh } from "./TetMesh";
import { createBubbleState } from "./BubbleState";

async function initialise() {
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  await renderer.init();

  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10141c);

  const tetMesh = createTetMesh(2);

  const bubbleState = createBubbleState(tetMesh);

  console.log("Bubble rest measurements:", {
    volume: bubbleState.restVolume,
    surfaceArea: bubbleState.restSurfaceArea,
    velocityComponents: bubbleState.velocities.length,
  });

  let positive = 0;
  let negative = 0;
  let degenerate = 0;

  const p = tetMesh.restPositions;

  for (let i = 0; i < tetMesh.tetrahedra.length; i += 4) {
    const centre = tetMesh.tetrahedra[i] * 3;
    const a = tetMesh.tetrahedra[i + 1] * 3;
    const b = tetMesh.tetrahedra[i + 2] * 3;
    const c = tetMesh.tetrahedra[i + 3] * 3;

    const ax = p[a] - p[centre];
    const ay = p[a + 1] - p[centre + 1];
    const az = p[a + 2] - p[centre + 2];

    const bx = p[b] - p[centre];
    const by = p[b + 1] - p[centre + 1];
    const bz = p[b + 2] - p[centre + 2];

    const cx = p[c] - p[centre];
    const cy = p[c + 1] - p[centre + 1];
    const cz = p[c + 2] - p[centre + 2];

    const volume =
      (ax * (by * cz - bz * cy) +
        ay * (bz * cx - bx * cz) +
        az * (bx * cy - by * cx)) /
      6;

    if (volume > 1e-8) {
      positive++;
    } else if (volume < -1e-8) {
      negative++;
    } else {
      degenerate++;
    }
  }

  console.log("Tetrahedral mesh diagnostics:", {
    vertices: tetMesh.restPositions.length / 3,
    tetrahedra: tetMesh.tetrahedra.length / 4,
    surfaceTriangles: tetMesh.surfaceIndices.length / 3,
    positive,
    negative,
    degenerate,
  });

  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    100,
  );

  camera.position.set(0, 0, 5);

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(tetMesh.restPositions, 3),
  );

  geometry.setIndex(Array.from(tetMesh.surfaceIndices));
  geometry.computeVertexNormals();

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x8acbff,
    roughness: 0.12,
    metalness: 0,
    transmission: 0.85,
    thickness: 0.5,
    ior: 1.33,
    transparent: true,
  });

  const bubble = new THREE.Mesh(geometry, material);
  scene.add(bubble);

  const wireframe = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
    }),
  );
  scene.add(wireframe);

  const ambientLight = new THREE.AmbientLight(0xffffff, 1);
  scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0xffffff, 3);
  directionalLight.position.set(3, 4, 5);
  scene.add(directionalLight);

  function animate() {
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(animate);

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

initialise().catch(console.error);
