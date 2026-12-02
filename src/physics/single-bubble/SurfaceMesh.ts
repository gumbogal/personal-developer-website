import * as THREE from "three";

export interface SurfaceMesh {
  /** Original, undeformed vertex positions. */
  restPositions: Float32Array;

  /** Current vertex positions. */
  positions: Float32Array;

  /** Surface-point numbers grouped in threes, one group for each triangle. */
  triangles: Uint32Array;

  /** For each surface point, the numbers of the points beside it. */
  neighbours: number[][];
}

/**
 * Builds a round triangle mesh and records which points touch each other.
 * The neighbour list is later used to smooth out dents and bumps.
 */
export function createSurfaceMesh(detail = 2): SurfaceMesh {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const positionAttribute = geometry.getAttribute("position");

  const vertices: number[] = [];
  const triangles: number[] = [];
  const vertexMap = new Map<string, number>();

  // Three stores a triangle's corners separately; merge matching corners so
  // adjacent triangles share the same movable point.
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

  // Record touching points so later steps can find a point's local surface.
  const neighbours = Array.from(
    { length: vertices.length / 3 },
    () => new Set<number>(),
  );

  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i];
    const b = triangles[i + 1];
    const c = triangles[i + 2];

    neighbours[a].add(b);
    neighbours[a].add(c);

    neighbours[b].add(a);
    neighbours[b].add(c);

    neighbours[c].add(a);
    neighbours[c].add(b);
  }

  geometry.dispose();

  const restPositions = new Float32Array(vertices);

  return {
    restPositions,
    positions: restPositions.slice(),
    triangles: new Uint32Array(triangles),
    neighbours: neighbours.map((set) => Array.from(set)),
  };
}
