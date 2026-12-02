import type { SurfaceMesh } from "./SurfaceMesh";

export interface EdgeConstraint {
  a: number;
  b: number;
  restLength: number;
}

export function createEdgeConstraints(mesh: SurfaceMesh): EdgeConstraint[] {
  const constraints: EdgeConstraint[] = [];
  const edges = new Set<string>();

  const positions = mesh.restPositions;
  const triangles = mesh.triangles;

  for (let i = 0; i < triangles.length; i += 3) {
    const triangle = [triangles[i], triangles[i + 1], triangles[i + 2]];

    for (let j = 0; j < 3; j++) {
      const a = triangle[j];
      const b = triangle[(j + 1) % 3];

      const key = `${Math.min(a, b)}:${Math.max(a, b)}`;

      if (edges.has(key)) continue;
      edges.add(key);

      const dx = positions[b * 3] - positions[a * 3];
      const dy = positions[b * 3 + 1] - positions[a * 3 + 1];
      const dz = positions[b * 3 + 2] - positions[a * 3 + 2];

      constraints.push({
        a,
        b,
        restLength: Math.sqrt(dx * dx + dy * dy + dz * dz),
      });
    }
  }

  return constraints;
}

/**
 * Applies one pass of edge-length corrections.
 *
 * stiffness:
 * 0 = no resistance
 * 1 = fully restores the original edge lengths
 */
export function solveEdgeConstraints(
  mesh: SurfaceMesh,
  constraints: EdgeConstraint[],
  stiffness: number,
): void {
  const positions = mesh.positions;
  const correction = Math.max(0, Math.min(1, stiffness));

  for (const edge of constraints) {
    const a = edge.a * 3;
    const b = edge.b * 3;

    const dx = positions[b] - positions[a];
    const dy = positions[b + 1] - positions[a + 1];
    const dz = positions[b + 2] - positions[a + 2];

    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (distance < 1e-8) continue;

    const difference = (distance - edge.restLength) / distance;
    const amount = difference * correction * 0.5;

    const cx = dx * amount;
    const cy = dy * amount;
    const cz = dz * amount;

    positions[a] += cx;
    positions[a + 1] += cy;
    positions[a + 2] += cz;

    positions[b] -= cx;
    positions[b + 1] -= cy;
    positions[b + 2] -= cz;
  }
}
