import type { SurfaceMesh } from "./SurfaceMesh";
import type { BubbleState } from "./BubbleState";
import { measureBubble } from "./BubbleGeometry";

export interface PressureSettings {
  /** How strongly the bubble pushes back when its size changes. */
  stiffness: number;
}

/**
 * Finds which way each surface point should move to change the bubble's size.
 * The returned values describe both the direction and amount of that change.
 */
export function calculateVolumeGradient(mesh: SurfaceMesh): Float32Array {
  const positions = mesh.positions;
  const surfaceIndices = mesh.triangles;
  const gradient = new Float32Array(positions.length);

  for (let i = 0; i < surfaceIndices.length; i += 3) {
    const a = surfaceIndices[i] * 3;
    const b = surfaceIndices[i + 1] * 3;
    const c = surfaceIndices[i + 2] * 3;

    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];

    const bx = positions[b];
    const by = positions[b + 1];
    const bz = positions[b + 2];

    const cx = positions[c];
    const cy = positions[c + 1];
    const cz = positions[c + 2];

    const crossBCX = by * cz - bz * cy;
    const crossBCY = bz * cx - bx * cz;
    const crossBCZ = bx * cy - by * cx;

    const crossCAX = cy * az - cz * ay;
    const crossCAY = cz * ax - cx * az;
    const crossCAZ = cx * ay - cy * ax;

    const crossABX = ay * bz - az * by;
    const crossABY = az * bx - ax * bz;
    const crossABZ = ax * by - ay * bx;

    gradient[a] += crossBCX / 6;
    gradient[a + 1] += crossBCY / 6;
    gradient[a + 2] += crossBCZ / 6;

    gradient[b] += crossCAX / 6;
    gradient[b + 1] += crossCAY / 6;
    gradient[b + 2] += crossCAZ / 6;

    gradient[c] += crossABX / 6;
    gradient[c + 1] += crossABY / 6;
    gradient[c + 2] += crossABZ / 6;
  }

  return gradient;
}

/**
 * Estimates the push or pull needed to bring the bubble back toward its
 * starting size.
 */
export function calculatePressureForces(
  state: BubbleState,
  settings: PressureSettings,
): {
  pressure: number;
  currentVolume: number;
  forces: Float32Array;
} {
  // Compare the current size with the saved starting size.
  const currentVolume = measureBubble(state.mesh, true).volume;

  if (currentVolume <= 0) {
    throw new Error("Bubble has zero or negative volume.");
  }

  // A smaller bubble pushes outward; a larger one is pulled inward.
  const pressure = settings.stiffness * (state.restVolume / currentVolume - 1);

  const gradient = calculateVolumeGradient(state.mesh);
  const forces = new Float32Array(gradient.length);

  for (let i = 0; i < gradient.length; i++) {
    forces[i] = gradient[i] * pressure;
  }

  return {
    pressure,
    currentVolume,
    forces,
  };
}
