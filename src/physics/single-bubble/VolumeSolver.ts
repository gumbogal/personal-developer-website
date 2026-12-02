import type { SurfaceMesh } from "./SurfaceMesh";
import { measureBubble } from "./BubbleGeometry";
import { calculateVolumeGradient } from "./PressureSolver";
import type { BubbleState } from "./BubbleState";

export interface VolumeConstraint {
  restVolume: number;
  lambda: number;
}

/**
 * Creates a volume constraint for the bubble.
 */
export function createVolumeConstraint(restVolume: number): VolumeConstraint {
  return {
    restVolume,
    lambda: 0,
  };
}

/**
 * Resets the accumulated XPBD correction before a new physics step.
 */
export function resetVolumeConstraintLambda(
  constraint: VolumeConstraint,
): void {
  constraint.lambda = 0;
}

/**
 * Preserves the bubble's volume using XPBD.
 *
 * Lower compliance means a stiffer volume constraint.
 * Zero compliance attempts to preserve volume exactly.
 */
export function solveVolumeConstraint(
  mesh: SurfaceMesh,
  constraint: VolumeConstraint,
  deltaTime: number,
  compliance: number,
): number {
  const currentVolume = measureBubble(mesh, true).volume;
  const volumeError = currentVolume - constraint.restVolume;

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
