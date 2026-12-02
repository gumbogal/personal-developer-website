import type { SurfaceMesh } from "./SurfaceMesh";
import { measureBubble } from "./BubbleGeometry";

export interface BubbleState {
  mesh: SurfaceMesh;

  /** Velocity of each vertex, stored as x, y, z triples. */
  velocities: Float32Array;

  /** Original enclosed volume of the bubble. */
  restVolume: number;

  /** Original surface area of the bubble. */
  restSurfaceArea: number;
}

export function createBubbleState(mesh: SurfaceMesh): BubbleState {
  const measurements = measureBubble(mesh);

  return {
    mesh,
    velocities: new Float32Array(mesh.positions.length),
    restVolume: measurements.volume,
    restSurfaceArea: measurements.surfaceArea,
  };
}
