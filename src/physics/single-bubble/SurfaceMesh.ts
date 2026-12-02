import * as THREE from "three";

export interface SurfaceMesh {
  /** Original, undeformed vertex positions. */
  restPositions: Float32Array;

  /** Current vertex positions. */
  positions: Float32Array;

  /** Three vertex indices for every surface triangle. */
  triangles: Uint32Array;
}

export function createSurfaceMesh(detail = 2): SurfaceMesh {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const positionAttribute = geometry.getAttribute("position");

  const vertices: number[] = [];
  const triangles: number[] = [];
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

    triangles.push(vertexIndex);
  }

  geometry.dispose();

  const restPositions = new Float32Array(vertices);

  return {
    restPositions,
    positions: restPositions.slice(),
    triangles: new Uint32Array(triangles),
  };
}
