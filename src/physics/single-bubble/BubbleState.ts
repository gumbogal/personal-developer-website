import type { SurfaceMesh } from "./SurfaceMesh";
import { measureBubble } from "./BubbleGeometry";

export interface BubbleState {
  /** The surface points and triangles that make up the bubble. */
  mesh: SurfaceMesh;

  /** Velocity of each vertex, stored as x, y, z triples. */
  velocities: Float32Array;

  /** Original enclosed volume of the bubble. */
  restVolume: number;

  /** Original surface area of the bubble. */
  restSurfaceArea: number;
}

export function createBubbleState(mesh: SurfaceMesh): BubbleState {
  // Save the starting size so the solver can restore it after a dent.
  const measurements = measureBubble(mesh);

  return {
    mesh,
    velocities: new Float32Array(mesh.positions.length),
    restVolume: measurements.volume,
    restSurfaceArea: measurements.surfaceArea,
  };
}
