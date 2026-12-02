import "./style.css";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SoftBodyBubble } from "./bubbles/SoftBodyBubble";
import { config } from "./config";

/** Movement, depth, and temporary collision effects for one background bubble. */
interface BackgroundBubbleState {
  mesh: THREE.Group;
  /** Sideways direction and speed. */
  velocity: THREE.Vector2;
  baseSize: number;
  drift: number;
  /** Values that move the bubble smoothly along its optional depth path. */
  depthPhase: number;
  depthSpeed: number;
  depthProgress: number;
  depthDirection: 1 | -1;
  travelsInDepth: boolean;
  /** The graphics-card effect uses these values to draw a dent on impact. */
  impactPosition: THREE.Vector3;
  impactStrength: number;
  shaderUniforms: ReturnType<typeof createBackgroundBubbleShaderUniforms>;
  shaderImpact: number;
  shaderImpactTarget: number;
  contactCompression: number;
}

/** Half-width and half-height of the visible world, measured from its center. */
interface ViewportBounds {
  x: number;
  y: number;
}

// Scene, camera, and post-processing.
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);

const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 3.0);
keyLight.position.set(-3, 5, 5);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffffff, 1.0);
fillLight.position.set(4, -2, 3);
scene.add(fillLight);

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.z = 5;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Create a procedural studio environment for reflective materials.
const roomEnvironment = new RoomEnvironment();
const pmremGenerator = new THREE.PMREMGenerator(renderer);

scene.environment = pmremGenerator.fromScene(roomEnvironment).texture;
scene.environmentIntensity = 1.0;

roomEnvironment.dispose();
pmremGenerator.dispose();

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(
  new BokehPass(scene, camera, {
    focus: 5,
    aperture: 0.0004,
    maxblur: 0.02,
  }),
);

// Shared sphere geometry and foreground bubble materials.
const geometry = new THREE.SphereGeometry(1, 32, 32);

const projectBubbleMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: config.projectBubbles.material.fillOpacity,
  roughness: 0.12,
  metalness: 0,
  clearcoat: 1.0,
  clearcoatRoughness: 0.08,
  side: THREE.DoubleSide,
});

// Foreground bubbles use SoftBodyBubble for movement and physics.
const projectBubbles: SoftBodyBubble[] = [];

for (let index = 0; index < config.projectBubbles.count; index++) {
  const bubble = new SoftBodyBubble(projectBubbleMaterial);

  projectBubbles.push(bubble);
  scene.add(bubble.mesh);
}

// Background bubbles share materials, while their motion data stays together.
const backgroundFillMaterial = new THREE.MeshBasicMaterial({
  color: config.backgroundBubbles.colors.fill,
  transparent: true,
  opacity: config.backgroundBubbles.material.fillOpacity,
  depthWrite: false,
});

const backgroundOutlineMaterial = new THREE.MeshBasicMaterial({
  color: config.backgroundBubbles.colors.outline,
  transparent: true,
  opacity: config.backgroundBubbles.material.outlineOpacity,
  wireframe: true,
  depthWrite: false,
});

function createBackgroundBubbleShaderUniforms() {
  // Shared between the fill and outline so both surfaces deform together.
  return {
    uTime: { value: 0 },
    uImpactPosition: {
      value: new THREE.Vector3(0, 0, 1),
    },
    uImpactStrength: { value: 0 },
  };
}

function addBackgroundBubbleDeformation(
  material: THREE.MeshBasicMaterial,
  uniforms: ReturnType<typeof createBackgroundBubbleShaderUniforms>,
): void {
  // These simple ripples and dents run on the graphics card, avoiding the
  // heavier vertex-by-vertex physics used for the larger foreground bubbles.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uImpactPosition = uniforms.uImpactPosition;
    shader.uniforms.uImpactStrength = uniforms.uImpactStrength;

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `
        #include <common>
        uniform float uTime;
        uniform vec3 uImpactPosition;
        uniform float uImpactStrength;
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `
        #include <begin_vertex>

        float waveA = sin(position.x * 4.0 + uTime * 1.5);
        float waveB = sin(position.y * 3.0 - uTime * 1.2);
        float waveC = sin(position.z * 5.0 + uTime * 0.8);

        float displacement = (waveA * waveB + waveC * 0.35) * 0.12;

        transformed += normal * displacement;

        float impactDot = dot(
          normalize(position),
          normalize(uImpactPosition)
        );

        // Make the dent strongest near the hit point and fade it across the surface.
        float impactFalloff = exp(-max(1.0 - impactDot, 0.0) * 2.0);

        float impactDent = -uImpactStrength * impactFalloff * 0.8;
        float impactBulge = uImpactStrength * impactFalloff * 0.3;

        transformed += normal * (impactDent + impactBulge);
      `,
    );
  };

  material.customProgramCacheKey = () => "background-bubble-deformation-v1";
}

const backgroundBubbleStates: BackgroundBubbleState[] = [];

// Fade background bubbles as they approach the foreground layer.
const fadeStartZ = -2;
const fadeEndZ = 0;

// Convert a bubble's depth into the visible width and height at that distance.
function getViewportBounds(z = 0): ViewportBounds {
  const distance = camera.position.z - z;
  const vertical =
    2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance;
  const horizontal = vertical * camera.aspect;

  return { x: horizontal / 2, y: vertical / 2 };
}

// Place a new background bubble within the visible area at a random depth.
function placeBackgroundBubble(mesh: THREE.Group): void {
  const { depthMin, depthMax, initialPadding } =
    config.backgroundBubbles.appearance;

  mesh.position.z = depthMin + Math.random() * (depthMax - depthMin);

  const bounds = getViewportBounds(mesh.position.z);
  const paddingX = bounds.x * initialPadding;
  const paddingY = bounds.y * initialPadding;

  mesh.position.x = (Math.random() * 2 - 1) * (bounds.x - paddingX);
  mesh.position.y = (Math.random() * 2 - 1) * (bounds.y - paddingY);
}

// Respawn a bubble just outside a random edge and point it back into view.
function spawnBackgroundBubble(mesh: THREE.Group): THREE.Vector2 {
  const { spawnPadding } = config.backgroundBubbles.appearance;

  const bounds = getViewportBounds(mesh.position.z);
  const edge = Math.floor(Math.random() * 4);
  const x = (Math.random() * 2 - 1) * bounds.x;
  const y = (Math.random() * 2 - 1) * bounds.y;

  if (edge === 0) {
    mesh.position.set(-bounds.x - spawnPadding, y, mesh.position.z);
    return new THREE.Vector2(1, (Math.random() - 0.5) * 0.8).normalize();
  }

  if (edge === 1) {
    mesh.position.set(bounds.x + spawnPadding, y, mesh.position.z);
    return new THREE.Vector2(-1, (Math.random() - 0.5) * 0.8).normalize();
  }

  if (edge === 2) {
    mesh.position.set(x, -bounds.y - spawnPadding, mesh.position.z);
    return new THREE.Vector2((Math.random() - 0.5) * 0.8, 1).normalize();
  }

  mesh.position.set(x, bounds.y + spawnPadding, mesh.position.z);
  return new THREE.Vector2((Math.random() - 0.5) * 0.8, -1).normalize();
}

// Build the background bubbles once; each frame only updates their positions.
for (let index = 0; index < config.backgroundBubbles.count; index++) {
  const mesh = new THREE.Group();
  const { sizeMin, sizeMax, depthTravelChance } =
    config.backgroundBubbles.appearance;

  const {
    driftMin,
    driftMax,
    speedMin,
    speedMax,
    depthSpeedMin,
    depthSpeedMax,
  } = config.backgroundBubbles.movement;

  const baseSize = sizeMin + Math.random() * (sizeMax - sizeMin);
  const drift = driftMin + Math.random() * (driftMax - driftMin);

  const direction = new THREE.Vector2(
    (Math.random() - 0.5) * 2,
    (Math.random() - 0.5) * 2,
  ).normalize();

  const speed = speedMin + Math.random() * (speedMax - speedMin);

  const fillMaterial = backgroundFillMaterial.clone();
  const outlineMaterial = backgroundOutlineMaterial.clone();

  const shaderUniforms = createBackgroundBubbleShaderUniforms();

  addBackgroundBubbleDeformation(fillMaterial, shaderUniforms);
  addBackgroundBubbleDeformation(outlineMaterial, shaderUniforms);

  // TODO: Potentially update with backgroundBubbleGeometry.
  mesh.add(
    new THREE.Mesh(geometry, fillMaterial),
    new THREE.Mesh(geometry, outlineMaterial),
  );

  mesh.scale.setScalar(baseSize);

  const travelsInDepth = Math.random() < depthTravelChance;

  if (travelsInDepth) {
    const depthMin = config.backgroundBubbles.appearance.depthPathMin;
    const depthMax = Math.min(
      config.backgroundBubbles.appearance.depthPathMax,
      0,
    );

    // Choose a starting point on the bubble's back-and-forth depth path.
    const depthProgress = Math.random();

    mesh.position.z = depthMin + depthProgress * (depthMax - depthMin);

    const bounds = getViewportBounds(mesh.position.z);
    const padding = 0.15;

    mesh.position.x = (Math.random() * 2 - 1) * bounds.x * (1 - padding);
    mesh.position.y = (Math.random() * 2 - 1) * bounds.y * (1 - padding);
  } else {
    placeBackgroundBubble(mesh);
  }

  backgroundBubbleStates.push({
    mesh,
    velocity: direction.multiplyScalar(speed),
    baseSize,
    drift,
    depthPhase: Math.random() * Math.PI * 2,
    depthSpeed: depthSpeedMin + Math.random() * (depthSpeedMax - depthSpeedMin),
    depthProgress: travelsInDepth
      ? (mesh.position.z - config.backgroundBubbles.appearance.depthPathMin) /
        (Math.min(config.backgroundBubbles.appearance.depthPathMax, 0) -
          config.backgroundBubbles.appearance.depthPathMin)
      : Math.random(),
    depthDirection: Math.random() < 0.5 ? 1 : -1,
    travelsInDepth,
    impactPosition: new THREE.Vector3(0, 0, 1),
    impactStrength: 0,
    shaderUniforms,
    shaderImpact: 0,
    shaderImpactTarget: 0,
    contactCompression: 0,
  });

  // scene.add(mesh);
}

// Advance foreground bubbles.
function updateProjectBubbles(deltaTime: number, time: number): void {
  // Each foreground bubble advances its own movement and surface physics.
  for (const bubble of projectBubbles) {
    bubble.update(deltaTime, time);
  }
}

// Gently damp bubbles as they approach the viewport boundaries.
function guideProjectBubblesAwayFromEdges(
  bounds: ViewportBounds,
  deltaTime: number,
): void {
  const influenceDistance = 0.8;
  const dampingStrength = 2.0;

  // Bubbles slow down gently near an edge instead of bouncing off it sharply.
  const influence = (distance: number): number => {
    const proximity = THREE.MathUtils.clamp(
      1 - distance / influenceDistance,
      0,
      1,
    );

    return proximity * proximity;
  };

  for (const bubble of projectBubbles) {
    const position = bubble.mesh.position;

    const rightExtent = bubble.getSurfaceExtent(new THREE.Vector3(1, 0, 0));
    const leftExtent = bubble.getSurfaceExtent(new THREE.Vector3(-1, 0, 0));
    const topExtent = bubble.getSurfaceExtent(new THREE.Vector3(0, 1, 0));
    const bottomExtent = bubble.getSurfaceExtent(new THREE.Vector3(0, -1));

    const rightDistance = bounds.x - (position.x + rightExtent);
    const leftDistance = bounds.x + (position.x - leftExtent);
    const topDistance = bounds.y - (position.y + topExtent);
    const bottomDistance = bounds.y + (position.y - bottomExtent);

    const damping = Math.exp(-dampingStrength * deltaTime);

    if (bubble.velocity.x > 0) {
      bubble.velocity.x *= Math.pow(damping, influence(rightDistance));
    }

    if (bubble.velocity.x < 0) {
      bubble.velocity.x *= Math.pow(damping, influence(leftDistance));
    }

    if (bubble.velocity.y > 0) {
      bubble.velocity.y *= Math.pow(damping, influence(topDistance));
    }

    if (bubble.velocity.y < 0) {
      bubble.velocity.y *= Math.pow(damping, influence(bottomDistance));
    }
  }
}

// Deform overlapping foreground bubbles and exchange velocity along the
// collision direction when they are moving toward one another.
function resolveProjectBubbleCollisions(): void {
  const restitution = 0.05;

  for (let firstIndex = 0; firstIndex < projectBubbles.length; firstIndex++) {
    for (
      let secondIndex = firstIndex + 1;
      secondIndex < projectBubbles.length;
      secondIndex++
    ) {
      const first = projectBubbles[firstIndex];
      const second = projectBubbles[secondIndex];

      const direction = new THREE.Vector3().subVectors(
        second.mesh.position,
        first.mesh.position,
      );

      const distance = direction.length();

      if (distance < 0.0001) {
        direction.set(1, 0, 0);
      } else {
        direction.divideScalar(distance);
      }

      const firstExtent = first.getSurfaceExtent(direction);
      const secondExtent = second.getSurfaceExtent(direction.clone().negate());

      // Use each bubble's current shape, not just its original round radius.
      const minimumDistance = firstExtent + secondExtent;

      if (distance >= minimumDistance) {
        continue;
      }

      const overlap = minimumDistance - distance;
      const contactDirection = new THREE.Vector2(direction.x, direction.y);

      // Dent the two facing patches, then make a small positional correction.
      first.applyContactDeformation(contactDirection, overlap);
      second.applyContactDeformation(contactDirection.clone().negate(), overlap);

      const separation = overlap * 0.1;

      first.mesh.position.addScaledVector(direction, -separation / 2);
      second.mesh.position.addScaledVector(direction, separation / 2);

      const relativeVelocity = second.velocity.clone().sub(first.velocity);
      const speedAlongCollision = relativeVelocity.dot(direction);

      if (speedAlongCollision < 0) {
        // Only exchange motion while the bubbles are moving into each other.
        const impulseStrength = (-(1 + restitution) * speedAlongCollision) / 2;
        const impulse = direction.clone().multiplyScalar(impulseStrength);
        const impactStrength = THREE.MathUtils.clamp(
          Math.abs(speedAlongCollision) * 12,
          0.025,
          0.12,
        );

        first.velocity.sub(impulse);
        second.velocity.add(impulse);

        first.applyImpact(contactDirection, impactStrength);
        second.applyImpact(
          contactDirection.clone().negate(),
          impactStrength,
        );
      }
    }
  }
}

// Keep foreground bubbles inside the viewport without repeatedly reversing
// bubbles that are already travelling away from a boundary.
function constrainProjectBubblesToViewport(bounds: ViewportBounds): void {
  // Use a soft bounce so bubbles stay visible without sticking to the edges.
  const boundaryRestitution = 0.3;

  for (const bubble of projectBubbles) {
    const rightExtent = bubble.getSurfaceExtent(new THREE.Vector3(1, 0, 0));
    const leftExtent = bubble.getSurfaceExtent(new THREE.Vector3(-1, 0, 0));
    const topExtent = bubble.getSurfaceExtent(new THREE.Vector3(0, 1, 0));
    const bottomExtent = bubble.getSurfaceExtent(new THREE.Vector3(0, -1));

    const position = bubble.mesh.position;

    if (position.x + rightExtent > bounds.x) {
      position.x = bounds.x - rightExtent;

      if (bubble.velocity.x > 0) {
        bubble.velocity.x *= -boundaryRestitution;
      }
    }

    if (position.x - leftExtent < -bounds.x) {
      position.x = -bounds.x + leftExtent;

      if (bubble.velocity.x < 0) {
        bubble.velocity.x *= -boundaryRestitution;
      }
    }

    if (position.y + topExtent > bounds.y) {
      position.y = bounds.y - topExtent;

      if (bubble.velocity.y > 0) {
        bubble.velocity.y *= -boundaryRestitution;
      }
    }

    if (position.y - bottomExtent < -bounds.y) {
      position.y = -bounds.y + bottomExtent;

      if (bubble.velocity.y < 0) {
        bubble.velocity.y *= -boundaryRestitution;
      }
    }
  }
}

// Move, pulse, and stretch background bubbles, then respawn those that leave
// the viewport. The depth path is sampled from each bubble's stored state.
function updateBackgroundBubbles(time: number, deltaTime: number): void {
  const appearance = config.backgroundBubbles.appearance;
  const movement = config.backgroundBubbles.movement;
  const depthMin = appearance.depthPathMin;
  const depthMax = Math.min(appearance.depthPathMax, 0);
  const depthRange = depthMax - depthMin;

  for (let index = 0; index < backgroundBubbleStates.length; index++) {
    const state = backgroundBubbleStates[index];
    const { mesh, velocity, baseSize } = state;

    // Some bubbles move between front and back; most stay at one depth.
    if (state.travelsInDepth) {
      state.depthProgress +=
        (state.depthDirection * state.depthSpeed * deltaTime) / depthRange;

      if (state.depthProgress >= 1) {
        state.depthProgress = 1;
        state.depthDirection = -1;
      }

      if (state.depthProgress <= 0) {
        state.depthProgress = 0;
        state.depthDirection = 1;
      }

      mesh.position.z = depthMin + state.depthProgress * depthRange;
    }

    const driftOffset =
      Math.sin(time * movement.driftFrequency + index) * state.drift;

    const frameScale = deltaTime * 60;

    mesh.position.x += (velocity.x + driftOffset) * frameScale;

    mesh.position.y +=
      (velocity.y +
        Math.cos(time * movement.driftFrequency + index) * state.drift) *
      frameScale;

    const pulse =
      1 +
      Math.sin(
        time * appearance.pulseFrequency + index * appearance.pulsePhaseOffset,
      ) *
        appearance.pulseAmplitude;

    const speed = velocity.length();

    // Let faster-moving background bubbles stretch slightly in their direction.
    const stretch =
      THREE.MathUtils.clamp(speed / movement.speedMax, 0, 1) * 0.16;

    // Smooth collision dents so they fade instead of popping on and off.
    state.shaderImpact = THREE.MathUtils.damp(
      state.shaderImpact,
      Math.min(state.contactCompression * 10, 1),
      3,
      deltaTime,
    );

    const depthT = THREE.MathUtils.clamp(
      (mesh.position.z - appearance.depthPathMin) /
        (appearance.depthPathMax - appearance.depthPathMin),
      0,
      1,
    );

    const depthColor = new THREE.Color().setHSL(depthT * 0.66, 1, 0.5);

    const debugFill = mesh.children[0] as THREE.Mesh;
    const debugOutline = mesh.children[1] as THREE.Mesh;

    (debugFill.material as THREE.MeshBasicMaterial).color.copy(depthColor);
    (debugOutline.material as THREE.MeshBasicMaterial).color.copy(depthColor);

    state.shaderUniforms.uTime.value = time;
    state.shaderUniforms.uImpactStrength.value = state.shaderImpact;

    state.shaderUniforms.uImpactPosition.value
      .copy(state.impactPosition)
      .applyAxisAngle(new THREE.Vector3(0, 0, 1), -mesh.rotation.z);

    const stretchX = 1 + stretch;
    const squashY = 1 / stretchX;

    mesh.rotation.z = Math.atan2(velocity.y, velocity.x);

    const visualSize = baseSize * pulse;

    mesh.scale.set(visualSize * stretchX, visualSize * squashY, visualSize);

    // Fade distant bubbles so the scene has a sense of depth.
    const opacityMultiplier =
      1 - THREE.MathUtils.smoothstep(mesh.position.z, fadeStartZ, fadeEndZ);

    const fill = mesh.children[0] as THREE.Mesh;
    const outline = mesh.children[1] as THREE.Mesh;

    (fill.material as THREE.MeshBasicMaterial).opacity =
      config.backgroundBubbles.material.fillOpacity * opacityMultiplier;

    (outline.material as THREE.MeshBasicMaterial).opacity =
      config.backgroundBubbles.material.outlineOpacity * opacityMultiplier;

    const bounds = getViewportBounds(mesh.position.z);
    const margin = Math.max(mesh.scale.x, appearance.spawnPadding);

    const hasLeftViewport =
      mesh.position.x > bounds.x + margin ||
      mesh.position.x < -bounds.x - margin ||
      mesh.position.y > bounds.y + margin ||
      mesh.position.y < -bounds.y - margin;

    if (hasLeftViewport) {
      const previousZ = mesh.position.z;
      const direction = spawnBackgroundBubble(mesh);

      if (!state.travelsInDepth) {
        mesh.position.z = previousZ;
      }

      const respawnSpeed =
        movement.speedMin +
        Math.random() * (movement.speedMax - movement.speedMin);

      velocity.copy(direction).multiplyScalar(respawnSpeed);
    }
  }
}

// Background collisions add a small impact squash and exchange velocity along
// the collision axis. Unlike the foreground, bubbles are not pushed apart.
function resolveBackgroundBubbleCollisions(): void {
  // Clear last frame's contact amount before checking all pairs again.
  for (const state of backgroundBubbleStates) {
    state.contactCompression = 0;
  }

  for (
    let firstIndex = 0;
    firstIndex < backgroundBubbleStates.length;
    firstIndex++
  ) {
    for (
      let secondIndex = firstIndex + 1;
      secondIndex < backgroundBubbleStates.length;
      secondIndex++
    ) {
      const first = backgroundBubbleStates[firstIndex];
      const second = backgroundBubbleStates[secondIndex];

      const direction = new THREE.Vector2(
        second.mesh.position.x - first.mesh.position.x,
        second.mesh.position.y - first.mesh.position.y,
      );

      // Bubbles only collide if they are close enough both on screen and in depth.
      const depthDistance = Math.abs(
        second.mesh.position.z - first.mesh.position.z,
      );

      const minimumDistance = first.baseSize + second.baseSize;
      const distance = direction.length();

      if (depthDistance >= minimumDistance || distance === 0) {
        continue;
      }

      const minimumXYDistance = Math.sqrt(
        minimumDistance * minimumDistance - depthDistance * depthDistance,
      );

      if (distance >= minimumXYDistance || distance === 0) {
        continue;
      }

      direction.normalize();

      const overlap = minimumXYDistance - distance;
      const separation = overlap * 0.05;

      first.mesh.position.x -= direction.x * separation;
      first.mesh.position.y -= direction.y * separation;

      second.mesh.position.x += direction.x * separation;
      second.mesh.position.y += direction.y * separation;

      const relativeVelocity = second.velocity.clone().sub(first.velocity);
      const speedAlongCollision = relativeVelocity.dot(direction);

      // A soft spring nudges the bubbles apart without a hard bounce.
      const springStrength = 0.00008;
      const dampingStrength = 0.00002;

      const repulsion =
        overlap * springStrength - speedAlongCollision * dampingStrength;

      const force = direction.clone().multiplyScalar(repulsion);

      first.velocity.addScaledVector(force, -1);
      second.velocity.addScaledVector(force, 1);

      // Convert overlap into a small visual dent, with a limit for deep overlap.
      const compression = THREE.MathUtils.clamp(
        overlap / minimumXYDistance,
        0,
        0.5,
      );

      first.contactCompression = Math.max(
        first.contactCompression,
        compression,
      );

      second.contactCompression = Math.max(
        second.contactCompression,
        compression,
      );

      const firstImpactDirection = new THREE.Vector3(
        direction.x,
        direction.y,
        0.25,
      );

      const secondImpactDirection = new THREE.Vector3(
        -direction.x,
        -direction.y,
        0.25,
      );

      first.impactPosition.copy(firstImpactDirection.normalize());
      second.impactPosition.copy(secondImpactDirection.normalize());

      first.shaderImpactTarget = Math.max(
        first.shaderImpactTarget,
        compression,
      );

      second.shaderImpactTarget = Math.max(
        second.shaderImpactTarget,
        compression,
      );

      first.shaderUniforms.uImpactPosition.value.copy(first.impactPosition);
      second.shaderUniforms.uImpactPosition.value.copy(second.impactPosition);
    }
  }
}

let previousFrameTime = 0;

// Run the simulation and render one frame, then schedule the next frame.
function animate(timestamp: number = performance.now()): void {
  const bounds = getViewportBounds();

  const deltaTime =
    previousFrameTime === 0
      ? 0
      : Math.min((timestamp - previousFrameTime) / 1000, 0.05);

  previousFrameTime = timestamp;

  // Update in order: drift, collide, then keep the foreground inside the view.
  guideProjectBubblesAwayFromEdges(bounds, deltaTime);
  updateProjectBubbles(deltaTime, timestamp / 1200);
  resolveProjectBubbleCollisions();
  constrainProjectBubblesToViewport(bounds);

  // Background movement is paused for now; enable these calls to use it.
  // updateBackgroundBubbles(timestamp / 1000, deltaTime);
  // resolveBackgroundBubbleCollisions();

  composer.render();
  requestAnimationFrame(animate);
}

// Keep the camera projection and renderer dimensions in sync with the window.
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

animate();
