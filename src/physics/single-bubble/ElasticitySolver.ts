import type { SurfaceMesh } from "./SurfaceMesh";

export interface EdgeConstraint {
  a: number;
  b: number;
  restLength: number;
  lambda: number;
}

/**
 * Creates a soft link between every pair of connected surface points.
 * These links help a dented bubble keep a smooth, connected skin.
 */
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
        lambda: 0,
      });
    }
  }

  return constraints;
}

/**
 * Clears remembered corrections before starting the next physics step.
 */
export function resetEdgeConstraintLambdas(
  constraints: EdgeConstraint[],
): void {
  for (const constraint of constraints) {
    constraint.lambda = 0;
  }
}

/**
 * Moves linked points back toward the distance they had in the round bubble.
 * This is the step that makes stretched or compressed patches spring back.
 *
 * The softness setting is called compliance: 0 is rigid, larger values are softer.
 */
export function solveEdgeConstraints(
  mesh: SurfaceMesh,
  constraints: EdgeConstraint[],
  deltaTime: number,
  compliance: number,
): void {
  const positions = mesh.positions;

  const alpha = Math.max(0, compliance) / (deltaTime * deltaTime);

  for (const edge of constraints) {
    const a = edge.a * 3;
    const b = edge.b * 3;

    const dx = positions[b] - positions[a];
    const dy = positions[b + 1] - positions[a + 1];
    const dz = positions[b + 2] - positions[a + 2];

    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (distance < 1e-8) continue;

    // Measure how much this link has stretched or shrunk.
    const constraintError = distance - edge.restLength;

    // Share a correction between the two connected points.
    const deltaLambda = (-constraintError - alpha * edge.lambda) / (2 + alpha);

    edge.lambda += deltaLambda;

    // Direction from vertex A to vertex B.
    const nx = dx / distance;
    const ny = dy / distance;
    const nz = dz / distance;

    // Move both vertices towards satisfying the constraint.
    positions[a] -= nx * deltaLambda;
    positions[a + 1] -= ny * deltaLambda;
    positions[a + 2] -= nz * deltaLambda;

    positions[b] += nx * deltaLambda;
    positions[b + 1] += ny * deltaLambda;
    positions[b + 2] += nz * deltaLambda;
  }
}
