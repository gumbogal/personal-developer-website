import type { SurfaceMesh } from "./SurfaceMesh";

/**
 * Finds how each surface point could move to make the bubble's skin smaller.
 * This direction is used like a gentle pulling force on the surface.
 */
export function calculateSurfaceAreaGradient(mesh: SurfaceMesh): Float32Array {
  const positions = mesh.positions;
  const triangles = mesh.triangles;

  const gradient = new Float32Array(positions.length);

  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3;
    const b = triangles[i + 1] * 3;
    const c = triangles[i + 2] * 3;

    // Read the triangle vertices.
    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];

    const bx = positions[b];
    const by = positions[b + 1];
    const bz = positions[b + 2];

    const cx = positions[c];
    const cy = positions[c + 1];
    const cz = positions[c + 2];

    // Calculate two edges.
    const abX = bx - ax;
    const abY = by - ay;
    const abZ = bz - az;

    const acX = cx - ax;
    const acY = cy - ay;
    const acZ = cz - az;

    // Calculate the triangle's normal.
    const normalX = abY * acZ - abZ * acY;
    const normalY = abZ * acX - abX * acZ;
    const normalZ = abX * acY - abY * acX;

    const normalLength = Math.sqrt(
      normalX * normalX + normalY * normalY + normalZ * normalZ,
    );

    if (normalLength < 1e-8) continue;

    const nx = normalX / normalLength;
    const ny = normalY / normalLength;
    const nz = normalZ / normalLength;

    // Work out how much moving each corner would change this triangle's area.
    const gradientAX = 0.5 * ((by - cy) * nz - (bz - cz) * ny);
    const gradientAY = 0.5 * ((bz - cz) * nx - (bx - cx) * nz);
    const gradientAZ = 0.5 * ((bx - cx) * ny - (by - cy) * nx);

    const gradientBX = 0.5 * ((cy - ay) * nz - (cz - az) * ny);
    const gradientBY = 0.5 * ((cz - az) * nx - (cx - ax) * nz);
    const gradientBZ = 0.5 * ((cx - ax) * ny - (cy - ay) * nx);

    const gradientCX = 0.5 * ((ay - by) * nz - (az - bz) * ny);
    const gradientCY = 0.5 * ((az - bz) * nx - (ax - bx) * nz);
    const gradientCZ = 0.5 * ((ax - bx) * ny - (ay - by) * nx);

    // Accumulate the gradients.
    gradient[a] += gradientAX;
    gradient[a + 1] += gradientAY;
    gradient[a + 2] += gradientAZ;

    gradient[b] += gradientBX;
    gradient[b + 1] += gradientBY;
    gradient[b + 2] += gradientBZ;

    gradient[c] += gradientCX;
    gradient[c + 1] += gradientCY;
    gradient[c + 2] += gradientCZ;
  }

  return gradient;
}

/**
 * Gently pulls the surface toward a smaller, smoother shape.
 *
 * Volume preservation must be solved separately to prevent
 * the bubble from simply collapsing.
 */
export function applySurfaceTension(
  mesh: SurfaceMesh,
  velocities: Float32Array,
  strength: number,
  deltaTime: number,
): void {
  const gradient = calculateSurfaceAreaGradient(mesh);

  for (let i = 0; i < velocities.length; i++) {
    velocities[i] -= gradient[i] * strength * deltaTime;
  }
}
