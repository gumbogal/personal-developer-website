import type { SurfaceMesh } from "./SurfaceMesh";
import { measureBubble } from "./BubbleGeometry";
import { calculateVolumeGradient } from "./PressureSolver";

/**
 * Corrects vertex positions to resist changes in enclosed volume.
 *
 * stiffness:
 * 0 = no volume preservation
 * 1 = full volume correction
 */
export function solveVolumeConstraint(
  mesh: SurfaceMesh,
  restVolume: number,
  stiffness: number,
): number {
  const currentVolume = measureBubble(mesh, true).volume;
  const volumeError = currentVolume - restVolume;

  if (Math.abs(volumeError) < 1e-8) {
    return currentVolume;
  }

  const gradient = calculateVolumeGradient(mesh);

  // Calculate the total squared gradient.
  let gradientLengthSquared = 0;

  for (let i = 0; i < gradient.length; i++) {
    gradientLengthSquared += gradient[i] * gradient[i];
  }

  if (gradientLengthSquared < 1e-12) {
    return currentVolume;
  }

  const correctionStrength = Math.max(0, Math.min(1, stiffness));

  const scale = (-volumeError * correctionStrength) / gradientLengthSquared;

  // Apply the correction to every vertex.
  for (let i = 0; i < mesh.positions.length; i++) {
    mesh.positions[i] += gradient[i] * scale;
  }

  return measureBubble(mesh, true).volume;
}
