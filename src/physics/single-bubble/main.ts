import * as THREE from "three/webgpu";

import { createSurfaceMesh } from "./SurfaceMesh";
import { createBubbleState } from "./BubbleState";
import {
  createEdgeConstraints,
  resetEdgeConstraintLambdas,
  solveEdgeConstraints,
} from "./ElasticitySolver";
import {
  createVolumeConstraint,
  resetVolumeConstraintLambda,
  solveVolumeConstraint,
} from "./VolumeSolver";
import { measureBubble } from "./BubbleGeometry";
import { applySurfaceTension } from "./SurfaceTensionSolver";

// --------------------------------------------------
// Scene setup
// --------------------------------------------------

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x10121f);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);

camera.position.set(0, 0, 5);
camera.lookAt(0, 0, 0);

// --------------------------------------------------
// Renderer
// --------------------------------------------------

const renderer = new THREE.WebGPURenderer({
  antialias: true,
});

renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);

document.body.appendChild(renderer.domElement);

// --------------------------------------------------
// Lighting
// --------------------------------------------------

const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 3);
directionalLight.position.set(3, 4, 5);
scene.add(directionalLight);

// --------------------------------------------------
// Bubble simulation setup
// --------------------------------------------------

const surfaceMesh = createSurfaceMesh(2);
const bubbleState = createBubbleState(surfaceMesh);

const edgeConstraints = createEdgeConstraints(surfaceMesh);

const volumeConstraint = createVolumeConstraint(bubbleState.restVolume);

// --------------------------------------------------
// Initial deformation
// --------------------------------------------------

// Push a small patch inward so the demo starts with a visible dent.
const initialImpulse = 20.0;

for (let i = 0; i < surfaceMesh.positions.length; i += 3) {
  const x = surfaceMesh.positions[i];
  const y = surfaceMesh.positions[i + 1];
  const z = surfaceMesh.positions[i + 2];

  if (x > 0.55 && y > 0.1 && z > 0.4) {
    const length = Math.sqrt(x * x + y * y + z * z);

    if (length === 0) continue;

    bubbleState.velocities[i] -= (x / length) * initialImpulse;
    bubbleState.velocities[i + 1] -= (y / length) * initialImpulse;
    bubbleState.velocities[i + 2] -= (z / length) * initialImpulse;
  }
}

// Balance the pushes so the whole bubble deforms without flying away.
const vertexCount = surfaceMesh.positions.length / 3;

const averageVelocity = new THREE.Vector3();

for (let i = 0; i < bubbleState.velocities.length; i += 3) {
  averageVelocity.x += bubbleState.velocities[i];
  averageVelocity.y += bubbleState.velocities[i + 1];
  averageVelocity.z += bubbleState.velocities[i + 2];
}

averageVelocity.divideScalar(vertexCount);

for (let i = 0; i < bubbleState.velocities.length; i += 3) {
  bubbleState.velocities[i] -= averageVelocity.x;
  bubbleState.velocities[i + 1] -= averageVelocity.y;
  bubbleState.velocities[i + 2] -= averageVelocity.z;
}

// --------------------------------------------------
// Bubble visual geometry
// --------------------------------------------------

const bubbleGeometry = new THREE.BufferGeometry();

const positionAttribute = new THREE.BufferAttribute(surfaceMesh.positions, 3);

positionAttribute.setUsage(THREE.DynamicDrawUsage);

bubbleGeometry.setAttribute("position", positionAttribute);
bubbleGeometry.setIndex(Array.from(surfaceMesh.triangles));

bubbleGeometry.computeVertexNormals();

const bubbleMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x8acbff,
  roughness: 0.12,
  transmission: 0.85,
  thickness: 0.5,
  ior: 1.33,
  transparent: true,
});

const bubble = new THREE.Mesh(bubbleGeometry, bubbleMaterial);

scene.add(bubble);

// --------------------------------------------------
// Wireframe
// --------------------------------------------------

const wireframePositions = new Float32Array(edgeConstraints.length * 2 * 3);

const wireframeGeometry = new THREE.BufferGeometry();

const wireframeAttribute = new THREE.BufferAttribute(wireframePositions, 3);

wireframeAttribute.setUsage(THREE.DynamicDrawUsage);

wireframeGeometry.setAttribute("position", wireframeAttribute);

const wireframeMaterial = new THREE.LineBasicMaterial({
  color: 0x183c58,
  transparent: true,
  opacity: 0.5,
});

const wireframe = new THREE.LineSegments(wireframeGeometry, wireframeMaterial);

scene.add(wireframe);

// --------------------------------------------------
// Physics settings
// --------------------------------------------------

const fixedTimeStep = 1 / 120;
const solverIterations = 5;

const edgeCompliance = 1e-3;
const volumeCompliance = 0;

const surfaceTensionStrength = 0.1;
const damping = 0.995;

// --------------------------------------------------
// Physics update
// --------------------------------------------------

const previousPositions = new Float32Array(surfaceMesh.positions.length);

let diagnosticCounter = 0;

function updatePhysics(): void {
  // Remember the positions before integration.
  previousPositions.set(surfaceMesh.positions);

  // Apply surface tension if enabled.
  if (surfaceTensionStrength > 0) {
    applySurfaceTension(
      surfaceMesh,
      bubbleState.velocities,
      surfaceTensionStrength,
      fixedTimeStep,
    );
  }

  // Integrate vertex positions using their velocities.
  for (let i = 0; i < surfaceMesh.positions.length; i++) {
    surfaceMesh.positions[i] += bubbleState.velocities[i] * fixedTimeStep;
  }

  // Clear the previous corrections before this small physics step begins.
  resetEdgeConstraintLambdas(edgeConstraints);
  resetVolumeConstraintLambda(volumeConstraint);

  // Pull the surface links and total size back toward their saved values.
  for (let iteration = 0; iteration < solverIterations; iteration++) {
    solveEdgeConstraints(
      surfaceMesh,
      edgeConstraints,
      fixedTimeStep,
      edgeCompliance,
    );

    solveVolumeConstraint(
      surfaceMesh,
      volumeConstraint,
      fixedTimeStep,
      volumeCompliance,
    );
  }

  // Recalculate speed after constraints have moved any points back into place.
  for (let i = 0; i < bubbleState.velocities.length; i++) {
    bubbleState.velocities[i] =
      (surfaceMesh.positions[i] - previousPositions[i]) / fixedTimeStep;

    bubbleState.velocities[i] *= damping;
  }

  // Find the point that has moved farthest from its starting position.
  let maximumDeformation = 0;

  for (let i = 0; i < surfaceMesh.positions.length; i += 3) {
    const dx = surfaceMesh.positions[i] - surfaceMesh.restPositions[i];

    const dy = surfaceMesh.positions[i + 1] - surfaceMesh.restPositions[i + 1];

    const dz = surfaceMesh.positions[i + 2] - surfaceMesh.restPositions[i + 2];

    const deformation = Math.sqrt(dx * dx + dy * dy + dz * dz);

    maximumDeformation = Math.max(maximumDeformation, deformation);
  }

  // Print occasional measurements to help tune the physics.
  diagnosticCounter++;

  if (diagnosticCounter >= 30) {
    diagnosticCounter = 0;

    const measurements = measureBubble(surfaceMesh, true);

    const volumeDifference = measurements.volume - bubbleState.restVolume;

    const surfaceAreaDifference =
      measurements.surfaceArea - bubbleState.restSurfaceArea;

    console.log({
      deformation: maximumDeformation,
      volumeDifference,
      surfaceAreaDifference,
    });
  }
}

// --------------------------------------------------
// Visual geometry update
// --------------------------------------------------

function updateVisuals(): void {
  bubbleGeometry.computeVertexNormals();
  positionAttribute.needsUpdate = true;

  // Draw a line between every linked pair of surface points.
  let positionIndex = 0;

  for (const edge of edgeConstraints) {
    const a = edge.a * 3;
    const b = edge.b * 3;

    wireframePositions[positionIndex++] = surfaceMesh.positions[a];
    wireframePositions[positionIndex++] = surfaceMesh.positions[a + 1];
    wireframePositions[positionIndex++] = surfaceMesh.positions[a + 2];

    wireframePositions[positionIndex++] = surfaceMesh.positions[b];
    wireframePositions[positionIndex++] = surfaceMesh.positions[b + 1];
    wireframePositions[positionIndex++] = surfaceMesh.positions[b + 2];
  }

  wireframeAttribute.needsUpdate = true;
  wireframeGeometry.computeBoundingSphere();
}

// --------------------------------------------------
// Animation loop
// --------------------------------------------------

let previousFrameTime = 0;
let accumulatedTime = 0;

function animate(time: number): void {
  requestAnimationFrame(animate);

  if (previousFrameTime === 0) {
    previousFrameTime = time;
  }

  // Limit large time jumps after a paused tab so the simulation stays stable.
  const frameTime = Math.min((time - previousFrameTime) / 1000, 0.05);

  previousFrameTime = time;
  accumulatedTime += frameTime;

  while (accumulatedTime >= fixedTimeStep) {
    updatePhysics();
    accumulatedTime -= fixedTimeStep;
  }

  updateVisuals();

  renderer.render(scene, camera);
}

// --------------------------------------------------
// Window resizing
// --------------------------------------------------

window.addEventListener("resize", () => {
  // Keep the 3D view correctly shaped when the browser window changes size.
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --------------------------------------------------
// Start
// --------------------------------------------------

async function start(): Promise<void> {
  await renderer.init();
  requestAnimationFrame(animate);
}

start();
