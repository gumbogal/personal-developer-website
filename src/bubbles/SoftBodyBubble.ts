import * as THREE from "three";
import { config } from "../config";

import { createSurfaceMesh } from "../physics/single-bubble/SurfaceMesh";
import { createBubbleState } from "../physics/single-bubble/BubbleState";
import {
  createEdgeConstraints,
  resetEdgeConstraintLambdas,
  solveEdgeConstraints,
} from "../physics/single-bubble/ElasticitySolver";
import {
  createVolumeConstraint,
  resetVolumeConstraintLambda,
  solveVolumeConstraint,
} from "../physics/single-bubble/VolumeSolver";
import { applySurfaceTension } from "../physics/single-bubble/SurfaceTensionSolver";

// Physics settings.
const FIXED_TIME_STEP = 1 / 120;
const SOLVER_ITERATIONS = 5;
const EDGE_COMPLIANCE = 1e-3;
const VOLUME_COMPLIANCE = 0;
const SURFACE_TENSION_STRENGTH = 0.1;
const DAMPING = 0.995;

// Mesh detail 1 is a lighter starting point for multiple bubbles.
const MESH_DETAIL = 1;

export class SoftBodyBubble {
  mesh: THREE.Group;
  velocity: THREE.Vector3;

  private baseScale: number;
  private surfaceMesh;
  private bubbleState;
  private edgeConstraints;
  private volumeConstraint;

  private geometry: THREE.BufferGeometry;
  private positionAttribute: THREE.BufferAttribute;

  private accumulatedTime = 0;

  constructor(
    material: THREE.MeshBasicMaterial,
    outlineMaterial: THREE.Material,
  ) {
    this.mesh = new THREE.Group();

    // Create an independent deformable surface for this bubble.
    this.surfaceMesh = createSurfaceMesh(MESH_DETAIL);
    this.bubbleState = createBubbleState(this.surfaceMesh);
    this.edgeConstraints = createEdgeConstraints(this.surfaceMesh);
    this.volumeConstraint = createVolumeConstraint(this.bubbleState.restVolume);

    // Create geometry whose vertex positions can be updated by the physics.
    this.geometry = new THREE.BufferGeometry();

    this.positionAttribute = new THREE.BufferAttribute(
      this.surfaceMesh.positions,
      3,
    );

    this.positionAttribute.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute("position", this.positionAttribute);
    this.geometry.setIndex(Array.from(this.surfaceMesh.triangles));
    this.geometry.computeVertexNormals();

    // Give the bubble its fill, outline and glow.
    const fill = new THREE.Mesh(this.geometry, material.clone());
    const outline = new THREE.Mesh(this.geometry, outlineMaterial.clone());

    const glowMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: config.projectBubbles.glow.opacity,
      side: THREE.BackSide,
    });

    const glow = new THREE.Mesh(this.geometry, glowMaterial);
    glow.scale.setScalar(config.projectBubbles.glow.scale);

    this.mesh.add(fill, outline, glow);

    // Assign a random configured colour.
    const colors = config.projectBubbles.colors;
    const color = colors[Math.floor(Math.random() * colors.length)];
    (fill.material as THREE.MeshBasicMaterial).color.setHex(color);
    glowMaterial.color.setHex(color);

    // Assign a random configured size.
    this.baseScale =
      config.projectBubbles.appearance.sizeMin +
      Math.random() *
        (config.projectBubbles.appearance.sizeMax -
          config.projectBubbles.appearance.sizeMin);

    this.mesh.scale.setScalar(this.baseScale);

    // Start at a random position.
    this.mesh.position.set(Math.random() * 6 - 3, Math.random() * 4 - 2, 0);

    // Give the bubble a random movement direction and speed.
    const angle = Math.random() * Math.PI * 2;
    const speed =
      config.projectBubbles.movement.speedMin +
      Math.random() *
        (config.projectBubbles.movement.speedMax -
          config.projectBubbles.movement.speedMin);

    this.velocity = new THREE.Vector3(
      Math.cos(angle) * speed,
      Math.sin(angle) * speed,
      0,
    );
  }

  get collisionRadius(): number {
    return this.baseScale * 0.95;
  }

  /**
   * Measures the bubble's actual surface extent in a world-space direction.
   * Uses the current, potentially deformed vertex positions.
   */
  getSurfaceExtent(worldDirection: THREE.Vector3): number {
    // Convert the direction into the bubble's local coordinate system.
    const localDirection = worldDirection
      .clone()
      .normalize()
      .applyQuaternion(this.mesh.quaternion.clone().invert());

    const positions = this.surfaceMesh.positions;
    let maximumExtent = 0;

    // Find the furthest surface vertex in this direction.
    for (let i = 0; i < positions.length; i += 3) {
      const projection =
        positions[i] * localDirection.x +
        positions[i + 1] * localDirection.y +
        positions[i + 2] * localDirection.z;

      maximumExtent = Math.max(maximumExtent, projection);
    }

    // Convert local-space distance into world-space distance.
    return maximumExtent * this.mesh.scale.x;
  }

  /**
   * Pushes the surface inward at the point of impact.
   * The direction is supplied in world-space X/Y coordinates.
   */
  applyImpact(direction: THREE.Vector2, strength: number): void {
    // Convert the impact direction into the bubble's local coordinates.
    const localDirection = new THREE.Vector3(
      direction.x,
      direction.y,
      0,
    ).normalize();

    localDirection.applyAxisAngle(
      new THREE.Vector3(0, 0, 1),
      -this.mesh.rotation.z,
    );

    const impulse = strength * 24;

    const positions = this.surfaceMesh.positions;
    const velocities = this.bubbleState.velocities;

    // Only affect vertices on the side facing the impact.
    for (let i = 0; i < positions.length; i += 3) {
      const normal = new THREE.Vector3(
        positions[i],
        positions[i + 1],
        positions[i + 2],
      ).normalize();

      const alignment = normal.dot(localDirection);

      if (alignment <= 0.35) continue;

      const falloff = (alignment - 0.35) / 0.65;

      velocities[i] -= normal.x * impulse * falloff;
      velocities[i + 1] -= normal.y * impulse * falloff;
      velocities[i + 2] -= normal.z * impulse * falloff;
    }
  }

  /**
   * Applies sustained inward pressure while another bubble is in contact.
   */
  applyContactPressure(
    direction: THREE.Vector2,
    strength: number,
    deltaTime: number,
  ): void {
    const localDirection = new THREE.Vector3(
      direction.x,
      direction.y,
      0,
    ).normalize();

    localDirection.applyAxisAngle(
      new THREE.Vector3(0, 0, 1),
      -this.mesh.rotation.z,
    );

    const positions = this.surfaceMesh.positions;
    const velocities = this.bubbleState.velocities;

    const pressure = strength * 250 * deltaTime;

    for (let i = 0; i < positions.length; i += 3) {
      const normal = new THREE.Vector3(
        positions[i],
        positions[i + 1],
        positions[i + 2],
      ).normalize();

      const alignment = normal.dot(localDirection);

      if (alignment <= 0.35) continue;

      const falloff = (alignment - 0.35) / 0.65;

      velocities[i] -= normal.x * pressure * falloff;
      velocities[i + 1] -= normal.y * pressure * falloff;
      velocities[i + 2] -= normal.z * pressure * falloff;
    }
  }

  /**
   * Advances movement and soft-body physics.
   */
  update(deltaTime = 1 / 60): void {
    const frameScale = Math.min(deltaTime, 0.05) * 60;

    // Preserve the existing gentle random movement.
    const movement = config.projectBubbles.movement;

    this.velocity.x +=
      (Math.random() - 0.5) * movement.randomForceX * frameScale;

    this.velocity.y +=
      (Math.random() - 0.5) * movement.randomForceY * frameScale;

    this.velocity.clampLength(0, movement.maxSpeed);

    this.mesh.position.addScaledVector(this.velocity, frameScale);

    // Accumulate time so physics runs at a consistent fixed rate.
    this.accumulatedTime += Math.min(deltaTime, 0.05);

    while (this.accumulatedTime >= FIXED_TIME_STEP) {
      this.updatePhysics();
      this.accumulatedTime -= FIXED_TIME_STEP;
    }
  }

  private updatePhysics(): void {
    const positions = this.surfaceMesh.positions;
    const velocities = this.bubbleState.velocities;

    const previousPositions = positions.slice();

    // Apply surface tension.
    applySurfaceTension(
      this.surfaceMesh,
      velocities,
      SURFACE_TENSION_STRENGTH,
      FIXED_TIME_STEP,
    );

    // Move the surface vertices.
    for (let i = 0; i < positions.length; i++) {
      positions[i] += velocities[i] * FIXED_TIME_STEP;
    }

    // Reset XPBD corrections before solving.
    resetEdgeConstraintLambdas(this.edgeConstraints);
    resetVolumeConstraintLambda(this.volumeConstraint);

    // Solve elasticity and volume preservation.
    for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration++) {
      solveEdgeConstraints(
        this.surfaceMesh,
        this.edgeConstraints,
        FIXED_TIME_STEP,
        EDGE_COMPLIANCE,
      );

      solveVolumeConstraint(
        this.surfaceMesh,
        this.volumeConstraint,
        FIXED_TIME_STEP,
        VOLUME_COMPLIANCE,
      );
    }

    // Recalculate velocities after constraint corrections.
    for (let i = 0; i < velocities.length; i++) {
      velocities[i] =
        ((positions[i] - previousPositions[i]) / FIXED_TIME_STEP) * DAMPING;
    }

    // Update the visible mesh.
    this.positionAttribute.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }
}
