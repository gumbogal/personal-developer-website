import type { SurfaceMesh } from "./SurfaceMesh";

export interface BubbleMeasurements {
  volume: number;
  surfaceArea: number;
}

/**
 * Measures how much space the bubble encloses and how much skin it has.
 * By default this measures the saved round shape; pass true for the live shape.
 */
export function measureBubble(
  mesh: SurfaceMesh,
  useCurrentPositions = false,
): BubbleMeasurements {
  const positions = useCurrentPositions ? mesh.positions : mesh.restPositions;

  const triangles = mesh.triangles;

  let volume = 0;
  let surfaceArea = 0;

  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3;
    const b = triangles[i + 1] * 3;
    const c = triangles[i + 2] * 3;

    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];

    const bx = positions[b];
    const by = positions[b + 1];
    const bz = positions[b + 2];

    const cx = positions[c];
    const cy = positions[c + 1];
    const cz = positions[c + 2];

    // Treat this triangle and the center of the bubble as a tiny pyramid.
    volume +=
      (ax * (by * cz - bz * cy) +
        ay * (bz * cx - bx * cz) +
        az * (bx * cy - by * cx)) /
      6;

    // Add this triangle's area to the bubble's total skin area.
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;

    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;

    const crossX = aby * acz - abz * acy;
    const crossY = abz * acx - abx * acz;
    const crossZ = abx * acy - aby * acx;

    surfaceArea +=
      0.5 * Math.sqrt(crossX * crossX + crossY * crossY + crossZ * crossZ);
  }

  return {
    volume: Math.abs(volume),
    surfaceArea,
  };
}

export function calculateSurfaceArea(
  mesh: SurfaceMesh,
  useCurrentPositions = false,
): number {
  // Convenience helper for callers that only need the amount of surface skin.
  return measureBubble(mesh, useCurrentPositions).surfaceArea;
}
