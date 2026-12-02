import type { SurfaceMesh } from "./SurfaceMesh";
import { measureBubble } from "./BubbleGeometry";
import { calculateVolumeGradient } from "./PressureSolver";

export interface VolumeConstraint {
  restVolume: number;
  lambda: number;
}

/** Saves the bubble's starting size so later steps can restore it. */
export function createVolumeConstraint(restVolume: number): VolumeConstraint {
  return {
    restVolume,
    lambda: 0,
  };
}

/** Clears the previous step's correction before calculating a fresh one. */
export function resetVolumeConstraintLambda(
  constraint: VolumeConstraint,
): void {
  constraint.lambda = 0;
}

/**
 * Pushes the surface points so the bubble keeps about the same enclosed size.
 * Lower compliance makes this rule stronger; 0 tries to preserve size exactly.
 */
export function solveVolumeConstraint(
  mesh: SurfaceMesh,
  constraint: VolumeConstraint,
  deltaTime: number,
  compliance: number,
): number {
  // See how far the current bubble has moved from its saved volume.
  const currentVolume = measureBubble(mesh, true).volume;
  const volumeError = currentVolume - constraint.restVolume;

  // Find how each point contributes to changing the bubble's volume.
  const gradient = calculateVolumeGradient(mesh);

  let gradientLengthSquared = 0;

  for (let i = 0; i < gradient.length; i++) {
    gradientLengthSquared += gradient[i] * gradient[i];
  }

  if (gradientLengthSquared < 1e-12) {
    return currentVolume;
  }

  const alpha = Math.max(0, compliance) / (deltaTime * deltaTime);

  const deltaLambda =
    (-volumeError - alpha * constraint.lambda) /
    (gradientLengthSquared + alpha);

  constraint.lambda += deltaLambda;

  for (let i = 0; i < mesh.positions.length; i++) {
    mesh.positions[i] += gradient[i] * deltaLambda;
  }

  return measureBubble(mesh, true).volume;
}
