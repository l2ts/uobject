import { Reader } from "@l2ts/farchive";
import { className, objectProperties, path, type ObjectRef, type Package, type Vector } from "@l2ts/upackage";
import { readVector } from "./archive.ts";
import { ObjectError } from "./error.ts";
import type { Box, Sphere } from "./types.ts";

export interface BspNode {
  plane: [number, number, number, number];
  zoneMask: bigint;
  flags: number;
  vertexPool: number;
  surface: number;
  back: number;
  front: number;
  coplanar: number;
  collisionBound: number;
  renderBound: number;
  exclusiveSphere: Sphere;
  inclusiveSphere: Sphere;
  zones: [number, number];
  vertexCount: number;
  leaves: [number, number];
  section: number;
  firstVertex: number;
  lightMap: number;
}

export interface BspSurface {
  material: ObjectRef;
  flags: number;
  base: number;
  normal: number;
  textureU: number;
  textureV: number;
  brushPolygon: number;
  actor: ObjectRef;
  plane: [number, number, number, number];
  lightMapScale: number;
}

export type BspZoneNode = Pick<BspNode, "plane" | "front" | "back" | "zones">;

export function bspZoneAt(nodes: readonly BspZoneNode[], { x, y, z }: Vector): number | undefined {
  if (![x, y, z].every(Number.isFinite)) return undefined;
  let index = 0;
  for (let depth = 0; depth < nodes.length; depth++) {
    const node = nodes[index];
    if (!node) return undefined;
    const [nx, ny, nz, w] = node.plane;
    const front = nx * x + ny * y + nz * z >= w;
    index = front ? node.front : node.back;
    if (index < 0) return node.zones[front ? 1 : 0];
  }
  return undefined;
}

export interface BspModel {
  bounds: Box;
  sphere: Sphere;
  vectors: Vector[];
  points: Vector[];
  nodes: BspNode[];
  surfaces: BspSurface[];
  vertexPool: { point: number; side: number }[];
  trailingData: Uint8Array;
}

export function readBspModel(pkg: Package, ref: ObjectRef): BspModel {
  if (ref <= 0 || className(pkg, ref) !== "Model") throw new ObjectError(`${ref} is not a model in this package`);
  if (!(pkg.version === 117 && pkg.licensee === 0) && !(pkg.version === 123 && pkg.licensee === 18)) throw new ObjectError(`${path(pkg, ref)} uses an unsupported model layout (${pkg.version}/${pkg.licensee})`);
  const r = new Reader(pkg.exports[ref - 1]!.data, { offset: objectProperties(pkg, ref).end });
  const plane = (): BspNode["plane"] => [r.f32(), r.f32(), r.f32(), r.f32()];
  const sphere = (): Sphere => ({ center: readVector(r), radius: r.f32() });
  const array = <T>(minimumSize: number, read: () => T): T[] => {
    const count = r.index();
    if (count < 0 || count > Math.floor(r.remaining / minimumSize)) throw new ObjectError(`Invalid model array length ${count}`, r.offset);
    return Array.from({ length: count }, read);
  };
  const bounds: Box = { min: readVector(r), max: readVector(r), valid: r.u8() !== 0 };
  const boundingSphere = sphere();
  const vectors = array(12, () => readVector(r));
  const points = array(12, () => readVector(r));
  const nodes = array(87, (): BspNode => ({
    plane: plane(), zoneMask: r.u64(), flags: r.u8(),
    vertexPool: r.index(), surface: r.index(), back: r.index(), front: r.index(), coplanar: r.index(), collisionBound: r.index(), renderBound: r.index(),
    exclusiveSphere: sphere(), inclusiveSphere: sphere(), zones: [r.index(), r.index()], vertexCount: r.u8(), leaves: [r.i32(), r.i32()],
    section: r.i32(), firstVertex: r.i32(), lightMap: r.i32(),
  }));
  const surfaces = array(31, (): BspSurface => ({
    material: r.index(), flags: r.u32(), base: r.index(), normal: r.index(), textureU: r.index(), textureV: r.index(), brushPolygon: r.index(), actor: r.index(),
    plane: plane(), lightMapScale: r.f32(),
  }));
  const vertexPool = array(2, () => ({ point: r.index(), side: r.index() }));
  for (const node of nodes) {
    if (!node.vertexCount) continue;
    if (node.surface < 0 || node.surface >= surfaces.length || node.vertexPool < 0 || node.vertexPool + node.vertexCount > vertexPool.length) throw new ObjectError("Model node references missing geometry");
    const surface = surfaces[node.surface]!;
    if (surface.base < 0 || surface.base >= points.length || [surface.normal, surface.textureU, surface.textureV].some((index) => index < 0 || index >= vectors.length)) throw new ObjectError("Model surface references missing geometry");
    for (let i = 0; i < node.vertexCount; i++) {
      const vertex = vertexPool[node.vertexPool + i]!;
      if (vertex.point < 0 || vertex.point >= points.length) throw new ObjectError(`Model vertex references missing point ${vertex.point}`);
    }
  }
  return { bounds, sphere: boundingSphere, vectors, points, nodes, surfaces, vertexPool, trailingData: r.take(r.remaining) };
}
