# @l2ts/uobject

Read and write textures, sounds, static meshes, skeletal meshes and animations in
Unreal Engine 1 and 2 packages.

Uses [@l2ts/upackage](https://github.com/l2ts/upackage).

## Usage

```bash
npm install @l2ts/uobject
```

### Textures

```ts
import { readFile, writeFile } from "node:fs/promises";
import { build, findExport, parse } from "@l2ts/upackage";
import { decodeMip, encodeMip, mipmaps, readPalette, readTexture, relocators, writeTexture } from "@l2ts/uobject";

const pkg = parse(await readFile("Engine.utx"));
const ref = findExport(pkg, "DefaultTexture");

const texture = readTexture(pkg, ref);
const palette = texture.format === "P8" ? readPalette(pkg, texture.palette) : undefined;
const image = decodeMip(texture.mips[0]!, texture.format, palette);

const mips = mipmaps(image).map((mip) => encodeMip(mip, "DXT5"));
pkg.exports[ref - 1]!.data = writeTexture(pkg, ref, { ...texture, format: "DXT5", mips });
await writeFile("Engine.utx", build(pkg, { relocators }));
```

### Sounds

```ts
import { readFile, writeFile } from "node:fs/promises";
import { build, findExport, parse } from "@l2ts/upackage";
import { readSound, relocators, writeSound } from "@l2ts/uobject";

const pkg = parse(await readFile("Sounds.uax"));
const ref = findExport(pkg, "Step.Grass");

const sound = readSound(pkg, ref);
pkg.exports[ref - 1]!.data = writeSound(pkg, ref, { ...sound, data: await readFile("grass.wav") });
await writeFile("Sounds.uax", build(pkg, { relocators }));
```

### Meshes and animations

```ts
import { readFile, writeFile } from "node:fs/promises";
import { build, className, parse } from "@l2ts/upackage";
import { buildCollision, readMeshAnimation, readSkeletalMesh, readStaticMesh, relocators, writeMeshAnimation, writeSkeletalMesh, writeStaticMesh } from "@l2ts/uobject";

const pkg = parse(await readFile("Characters.ukx"));
for (const [i, entry] of pkg.exports.entries()) {
  const ref = i + 1;
  if (className(pkg, ref) === "StaticMesh") {
    const mesh = readStaticMesh(pkg, ref);
    mesh.vertices.forEach((vertex) => (vertex.position.z *= 2));
    mesh.collision = buildCollision(pkg, mesh);
    entry.data = writeStaticMesh(pkg, ref, mesh);
  }
  if (className(pkg, ref) === "SkeletalMesh") {
    const mesh = readSkeletalMesh(pkg, ref);
    mesh.scale = { x: 2, y: 2, z: 2 };
    entry.data = writeSkeletalMesh(pkg, ref, mesh);
  }
  if (className(pkg, ref) === "MeshAnimation") {
    const animation = readMeshAnimation(pkg, ref);
    animation.sequences.forEach((sequence) => (sequence.rate *= 2));
    entry.data = writeMeshAnimation(pkg, ref, animation);
  }
}
await writeFile("Characters.ukx", build(pkg, { relocators }));
```

Textures, sounds and meshes store absolute file offsets, so always build with `relocators`. For an export you add yourself, set its `offset` to 0 before writing its data.

`readStaticMeshMaterials(pkg, ref)` reads the declared material slots, preserving
import refs and empty slots (`null`).

`mergeSkeletalMeshParts([{ mesh: body }, { mesh: attachment, material: 2 }])`
combines raw geometry and weights for parts with an index-aligned skeleton.

### Static mesh collision

```ts
mesh.collision = buildCollision(pkg, mesh, { materials: [true, false] });

mesh.collision = buildCollision(pkg, mesh, { triangles: mesh.collision.triangles });
```

### BSP geometry

`readBspModel(pkg, ref)` reads a `Model`'s bounds, vectors, points, nodes, surfaces
and vertex pool. Supported version/licensee pairs are 117/0 and 123/18.

`bspZoneAt(model.nodes, point)` finds the zone at an `{ x, y, z }` point in the
nodes' coordinate space (Unreal coordinates for decoded models). It accepts
compact nodes with only `plane`, `front`, `back`, and `zones`, and returns
`undefined` if traversal cannot reach a terminal side.

### Material graphs

```ts
import { readFile } from "node:fs/promises";
import { findExport, parse } from "@l2ts/upackage";
import { readMaterialGraph } from "@l2ts/uobject";

const pkg = parse(await readFile("Materials.utx"));
const graph = await readMaterialGraph(pkg, findExport(pkg, "Surface"));
const material = graph.nodes[graph.root];
```
