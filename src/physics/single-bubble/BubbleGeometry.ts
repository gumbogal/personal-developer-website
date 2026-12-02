import type { TetMeshData } from "./TetMesh";

export interface BubbleMeasurements {
  volume: number;
  surfaceArea: number;
}

export function measureBubble(mesh: TetMeshData): BubbleMeasurements {
  const positions = mesh.restPositions;
  const tetrahedra = mesh.tetrahedra;
  const surfaceIndices = mesh.surfaceIndices;

  let volume = 0;
  let surfaceArea = 0;

  // Calculate enclosed volume from the tetrahedra.
  for (let i = 0; i < tetrahedra.length; i += 4) {
    const a = tetrahedra[i] * 3;
    const b = tetrahedra[i + 1] * 3;
    const c = tetrahedra[i + 2] * 3;
    const d = tetrahedra[i + 3] * 3;

    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];

    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];

    const adx = positions[d] - positions[a];
    const ady = positions[d + 1] - positions[a + 1];
    const adz = positions[d + 2] - positions[a + 2];

    const determinant =
      abx * (acy * adz - acz * ady) +
      aby * (acz * adx - acx * adz) +
      abz * (acx * ady - acy * adx);

    volume += determinant / 6;
  }

  // Calculate outer surface area from its triangles.
  for (let i = 0; i < surfaceIndices.length; i += 3) {
    const a = surfaceIndices[i] * 3;
    const b = surfaceIndices[i + 1] * 3;
    const c = surfaceIndices[i + 2] * 3;

    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];

    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];

    const crossX = aby * acz - abz * acy;
    const crossY = abz * acx - abx * acz;
    const crossZ = abx * acy - aby * acx;

    const doubleArea = Math.sqrt(
      crossX * crossX + crossY * crossY + crossZ * crossZ,
    );

    surfaceArea += doubleArea / 2;
  }

  return { volume, surfaceArea };
}
