import type { Vector } from "@l2ts/upackage";
import { ObjectError } from "./error.ts";
import type { MeshBone, Quat, SkeletalMesh } from "./types.ts";

export interface SkeletalMeshPart {
  mesh: Pick<SkeletalMesh, "bones" | "raw">;
  material?: number;
  boneRemap?: ReadonlyMap<number, number>;
}

function multiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

const conjugate = ({ x, y, z, w }: Quat): Quat => ({ x: -x, y: -y, z: -z, w });

function worldBind(bones: MeshBone[]) {
  const bind: { position: Vector; rotation: Quat }[] = [];
  for (const [index, bone] of bones.entries()) {
    const { x, y, z, w } = bone.orientation;
    const length = Math.hypot(x, y, z, w);
    if (!Number.isFinite(length) || !length || !Object.values(bone.position).every(Number.isFinite)) throw new ObjectError(`Invalid bind transform for ${bone.name}`);
    let rotation = { x: x / length, y: y / length, z: z / length, w: w / length };
    let position = bone.position;
    if (index) {
      const parent = bind[bone.parent];
      if (!parent) throw new ObjectError(`Invalid parent for ${bone.name}`);
      rotation = multiply(parent.rotation, conjugate(rotation));
      const offset = multiply(multiply(parent.rotation, { ...position, w: 0 }), conjugate(parent.rotation));
      position = { x: parent.position.x + offset.x, y: parent.position.y + offset.y, z: parent.position.z + offset.z };
    }
    bind.push({ position, rotation });
  }
  return bind;
}

export function mergeSkeletalMeshParts(parts: readonly SkeletalMeshPart[]): SkeletalMesh["raw"] {
  const bones = parts[0]?.mesh.bones;
  if (!bones?.length || (bones[0].parent !== 0 && bones[0].parent !== -1)) throw new ObjectError("Missing or invalid reference skeleton");
  const bind = worldBind(bones);
  const raw: SkeletalMesh["raw"] = { points: [], wedges: [], faces: [], influences: [], collapseWedges: [], faceLevels: [] };
  for (const { mesh, material, boneRemap } of parts) {
    if (bones.length !== mesh.bones.length || mesh.bones.some(({ parent }, index) =>
      index === 0 ? parent !== 0 && parent !== -1 : parent !== bones[index].parent)) throw new ObjectError("Skeletal mesh parts do not share a bone hierarchy");
    const partBind = mesh.bones === bones ? bind : worldBind(mesh.bones);
    for (const index of new Set(mesh.raw.influences.filter(({ weight }) => weight > 0).map(({ bone }) => bone))) {
      const a = bind[index];
      const b = partBind[index];
      if (!a || !b) throw new ObjectError(`Invalid bone index ${index}`);
      const distance = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);
      const dot = a.rotation.x * b.rotation.x + a.rotation.y * b.rotation.y + a.rotation.z * b.rotation.z + a.rotation.w * b.rotation.w;
      if (distance > 0.001 || Math.abs(dot) < Math.cos(0.001 / 2)) throw new ObjectError("Skeletal mesh parts do not share a bind pose");
    }

    const pointOffset = raw.points.length;
    const wedgeOffset = raw.wedges.length;
    for (const point of mesh.raw.points) raw.points.push({ ...point });
    for (const wedge of mesh.raw.wedges) {
      if (!mesh.raw.points[wedge.vertex]) throw new ObjectError(`Invalid wedge point ${wedge.vertex}`);
      raw.wedges.push({ ...wedge, vertex: wedge.vertex + pointOffset });
    }
    for (const face of mesh.raw.faces) {
      const wedges = face.wedges.map((wedge) => {
        if (!mesh.raw.wedges[wedge]) throw new ObjectError(`Invalid face wedge ${wedge}`);
        return wedge + wedgeOffset;
      }) as typeof face.wedges;
      raw.faces.push({ ...face, wedges, material: material ?? face.material });
    }
    for (const influence of mesh.raw.influences) {
      const bone = boneRemap?.get(influence.bone) ?? influence.bone;
      if (!bones[influence.bone] || !bones[bone] || !mesh.raw.points[influence.vertex] ||
        !Number.isFinite(influence.weight) || influence.weight < 0) throw new ObjectError("Invalid skin influence or bone remapping");
      raw.influences.push({ ...influence, vertex: influence.vertex + pointOffset, bone });
    }
  }
  return raw;
}
