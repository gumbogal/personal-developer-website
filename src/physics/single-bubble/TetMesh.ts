import * as THREE from "three";

export interface TetMeshData {
  /** Original, undeformed vertex positions. */
  restPositions: Float32Array;

  /** Current vertex positions, initially identical to rest positions. */
  positions: Float32Array;

  /** Four vertex indices for every tetrahedron. */
  tetrahedra: Uint32Array;

  /** Triangle indices describing the outer surface. */
  surfaceIndices: Uint32Array;
}

/**
 * Divides the bubble's surface into triangles and joins each one to a center
 * point, creating small pyramid-shaped pieces for volume-based calculations.
 */
export function createTetMesh(detail = 1): TetMeshData {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const positionAttribute = geometry.getAttribute("position");

  const vertices: number[] = [];
  const indices: number[] = [];
  const vertexMap = new Map<string, number>();

  // Merge duplicate vertices shared by neighbouring triangles.
  for (let i = 0; i < positionAttribute.count; i++) {
    const x = positionAttribute.getX(i);
    const y = positionAttribute.getY(i);
    const z = positionAttribute.getZ(i);

    const key = `${x.toFixed(6)},${y.toFixed(6)},${z.toFixed(6)}`;

    let vertexIndex = vertexMap.get(key);

    if (vertexIndex === undefined) {
      vertexIndex = vertices.length / 3;
      vertexMap.set(key, vertexIndex);

      vertices.push(x, y, z);
    }

    indices.push(vertexIndex);
  }

  geometry.dispose();

  const surfaceVertexCount = vertices.length / 3;
  const centreIndex = surfaceVertexCount;

  const restPositions = new Float32Array(vertices.length + 3);

  restPositions.set(vertices);

  // The central vertex sits at the origin.
  restPositions[centreIndex * 3] = 0;
  restPositions[centreIndex * 3 + 1] = 0;
  restPositions[centreIndex * 3 + 2] = 0;

  const surfaceIndices = new Uint32Array(indices);

  const faceCount = surfaceIndices.length / 3;
  const tetrahedra = new Uint32Array(faceCount * 4);

  // Join each surface triangle to the center to make one small tetrahedron.
  for (let face = 0; face < faceCount; face++) {
    const source = face * 3;
    const target = face * 4;

    tetrahedra[target] = centreIndex;
    tetrahedra[target + 1] = surfaceIndices[source];
    tetrahedra[target + 2] = surfaceIndices[source + 1];
    tetrahedra[target + 3] = surfaceIndices[source + 2];
  }

  return {
    restPositions,
    positions: restPositions.slice(),
    tetrahedra,
    surfaceIndices,
  };
}
