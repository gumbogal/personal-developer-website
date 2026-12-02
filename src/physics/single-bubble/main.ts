import * as THREE from "three/webgpu";

import { createBubbleState } from "./BubbleState";
import { createSurfaceMesh } from "./SurfaceMesh";
import {
  createEdgeConstraints,
  resetEdgeConstraintLambdas,
  solveEdgeConstraints,
} from "./ElasticitySolver";
import { solveVolumeConstraint } from "./VolumeSolver";
import { measureBubble } from "./BubbleGeometry";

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

  // Create the bubble.
  const surfaceMesh = createSurfaceMesh(2);
  const bubbleState = createBubbleState(surfaceMesh);
  const edgeConstraints = createEdgeConstraints(surfaceMesh);

  console.log("Bubble measurements:", {
    volume: bubbleState.restVolume,
    surfaceArea: bubbleState.restSurfaceArea,
    edgeConstraints: edgeConstraints.length,
  });

  // Push a small patch of the bubble inward.
  for (let i = 0; i < surfaceMesh.positions.length; i += 3) {
    const x = surfaceMesh.positions[i];
    const y = surfaceMesh.positions[i + 1];
    const z = surfaceMesh.positions[i + 2];

    // Select a small patch on the front-right side.
    if (x > 0.55 && y > 0.1 && z > 0.4) {
      const length = Math.sqrt(x * x + y * y + z * z);

      if (length > 0) {
        const impulse = 2.0;

        bubbleState.velocities[i] -= (x / length) * impulse;
        bubbleState.velocities[i + 1] -= (y / length) * impulse;
        bubbleState.velocities[i + 2] -= (z / length) * impulse;
      }
    }
  }

  // Remove overall movement while preserving local deformation.
  const vertexCount = surfaceMesh.positions.length / 3;

  let averageX = 0;
  let averageY = 0;
  let averageZ = 0;

  for (let i = 0; i < bubbleState.velocities.length; i += 3) {
    averageX += bubbleState.velocities[i];
    averageY += bubbleState.velocities[i + 1];
    averageZ += bubbleState.velocities[i + 2];
  }

  averageX /= vertexCount;
  averageY /= vertexCount;
  averageZ /= vertexCount;

  for (let i = 0; i < bubbleState.velocities.length; i += 3) {
    bubbleState.velocities[i] -= averageX;
    bubbleState.velocities[i + 1] -= averageY;
    bubbleState.velocities[i + 2] -= averageZ;
  }

  // Camera.
  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    100,
  );

  camera.position.set(0, 0, 5);

  // Bubble geometry.
  const geometry = new THREE.BufferGeometry();

  const positionAttribute = new THREE.BufferAttribute(surfaceMesh.positions, 3);

  geometry.setAttribute("position", positionAttribute);
  geometry.setIndex(Array.from(surfaceMesh.triangles));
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

  // Create a wireframe that follows the deforming surface.
  const wireframePositions = new Float32Array(edgeConstraints.length * 6);

  const wireframeGeometry = new THREE.BufferGeometry();

  const wireframeAttribute = new THREE.BufferAttribute(wireframePositions, 3);

  wireframeGeometry.setAttribute("position", wireframeAttribute);

  const wireframe = new THREE.LineSegments(
    wireframeGeometry,
    new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
    }),
  );

  scene.add(wireframe);

  // Lighting.
  scene.add(new THREE.AmbientLight(0xffffff, 1));

  const directionalLight = new THREE.DirectionalLight(0xffffff, 3);
  directionalLight.position.set(3, 4, 5);
  scene.add(directionalLight);

  // Physics settings.
  const fixedTimeStep = 1 / 120;
  const solverIterations = 5;
  const edgeCompliance = 1e-4;
  const volumeStiffness = 0.8;
  const damping = 0.98;

  const previousPositions = new Float32Array(surfaceMesh.positions.length);

  let accumulator = 0;
  let previousFrameTime = 0;

  function updatePhysics() {
    previousPositions.set(surfaceMesh.positions);

    // Move vertices according to their velocities.
    for (let i = 0; i < surfaceMesh.positions.length; i++) {
      surfaceMesh.positions[i] += bubbleState.velocities[i] * fixedTimeStep;
    }

    // Reset XPBD accumulators for this physics step.
    resetEdgeConstraintLambdas(edgeConstraints);

    // Resolve elasticity and volume constraints.
    for (let i = 0; i < solverIterations; i++) {
      solveEdgeConstraints(
        surfaceMesh,
        edgeConstraints,
        fixedTimeStep,
        edgeCompliance,
      );

      solveVolumeConstraint(
        surfaceMesh,
        bubbleState.restVolume,
        volumeStiffness,
      );
    }

    // Recalculate velocities after positional corrections.
    for (let i = 0; i < surfaceMesh.positions.length; i++) {
      bubbleState.velocities[i] =
        (surfaceMesh.positions[i] - previousPositions[i]) / fixedTimeStep;

      bubbleState.velocities[i] *= damping;
    }

    // Measure deformation relative to the bubble's centre.
    let averageX = 0;
    let averageY = 0;
    let averageZ = 0;

    for (let i = 0; i < surfaceMesh.positions.length; i += 3) {
      averageX += surfaceMesh.positions[i];
      averageY += surfaceMesh.positions[i + 1];
      averageZ += surfaceMesh.positions[i + 2];
    }

    averageX /= vertexCount;
    averageY /= vertexCount;
    averageZ /= vertexCount;

    let maximumDeformation = 0;

    for (let i = 0; i < surfaceMesh.positions.length; i += 3) {
      const dx =
        surfaceMesh.positions[i] - averageX - surfaceMesh.restPositions[i];

      const dy =
        surfaceMesh.positions[i + 1] -
        averageY -
        surfaceMesh.restPositions[i + 1];

      const dz =
        surfaceMesh.positions[i + 2] -
        averageZ -
        surfaceMesh.restPositions[i + 2];

      const displacement = Math.sqrt(dx * dx + dy * dy + dz * dz);

      maximumDeformation = Math.max(maximumDeformation, displacement);
    }

    // Measure enclosed volume.
    const currentVolume = measureBubble(surfaceMesh, true).volume;

    console.log({
      deformation: maximumDeformation,
      volumeDifference: currentVolume - bubbleState.restVolume,
    });
  }

  function updateWireframe() {
    const positions = surfaceMesh.positions;

    for (let i = 0; i < edgeConstraints.length; i++) {
      const edge = edgeConstraints[i];

      const a = edge.a * 3;
      const b = edge.b * 3;
      const target = i * 6;

      wireframePositions[target] = positions[a];
      wireframePositions[target + 1] = positions[a + 1];
      wireframePositions[target + 2] = positions[a + 2];

      wireframePositions[target + 3] = positions[b];
      wireframePositions[target + 4] = positions[b + 1];
      wireframePositions[target + 5] = positions[b + 2];
    }

    wireframeAttribute.needsUpdate = true;
  }

  // Animation loop.
  function animate(time: number) {
    if (previousFrameTime === 0) {
      previousFrameTime = time;
    }

    const frameDelta = Math.min((time - previousFrameTime) / 1000, 0.05);

    previousFrameTime = time;
    accumulator += frameDelta;

    while (accumulator >= fixedTimeStep) {
      updatePhysics();
      accumulator -= fixedTimeStep;
    }

    // Update the visible geometry.
    positionAttribute.needsUpdate = true;
    geometry.computeVertexNormals();

    updateWireframe();

    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(animate);

  // Window resizing.
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

initialise().catch(console.error);
