import assert from "node:assert/strict";
import { test } from "node:test";
import { Writer } from "@l2ts/farchive";
import { setObjectProperties, writeProperties } from "@l2ts/upackage";
import { mergeSkeletalMeshParts, readStaticMeshMaterials, readTextureAnimation, type MeshBone, type SkeletalMesh } from "../src/index.ts";
import { addObject, objectProperty, samplePackage } from "./package.ts";

test("reads declared static mesh material slots, including empty slots and imports", () => {
  const pkg = samplePackage();
  const texture = addObject(pkg, "Texture", "Texture");
  const mesh = addObject(pkg, "Mesh", "StaticMesh");
  assert.deepEqual(readStaticMeshMaterials(pkg, mesh), []);
  const writer = new Writer();
  writer.index(3);
  writer.bytes(writeProperties(pkg, [objectProperty("Material", texture)]));
  writer.bytes(writeProperties(pkg, []));
  writer.bytes(writeProperties(pkg, [objectProperty("Material", -1)]));
  const write = (value: Uint8Array) => setObjectProperties(pkg, mesh, [{ name: "Materials", type: "array", arrayIndex: 0, value }]);
  write(writer.result());
  assert.deepEqual(readStaticMeshMaterials(pkg, mesh), [texture, null, -1]);
  writer.u8(0);
  write(writer.result());
  assert.throws(() => readStaticMeshMaterials(pkg, mesh), /Unexpected data/);
});

test("reads texture frame links and timing without decoding pixels", () => {
  const pkg = samplePackage();
  const first = addObject(pkg, "First", "Texture");
  const second = addObject(pkg, "Second", "Texture", [objectProperty("AnimNext", first)]);
  setObjectProperties(pkg, first, [
    objectProperty("AnimNext", second),
    { name: "MaxFrameRate", type: "float", arrayIndex: 0, value: 12 },
    { name: "TotalFrameNum", type: "int", arrayIndex: 0, value: 2 },
  ]);
  assert.deepEqual(readTextureAnimation(pkg, first), {
    frames: [first, second], next: first, declaredFrames: 2, minFrameRate: undefined, maxFrameRate: 12,
  });
  setObjectProperties(pkg, second, []);
  assert.equal(readTextureAnimation(pkg, first).next, 0);
  setObjectProperties(pkg, second, [objectProperty("AnimNext", -1)]);
  assert.equal(readTextureAnimation(pkg, first).next, -1);
});

test("merges raw skinned parts and validates weighted bind poses before remapping", () => {
  const position = { x: 0, y: 0, z: 1 };
  const defaults = { flags: 0, length: 0, size: position, orientation: { x: 0, y: 0, z: 0, w: 1 } };
  const bones: MeshBone[] = [
    { ...defaults, name: "Root", parent: 0, position, children: 1 },
    { ...defaults, name: "Joint", parent: 0, position, children: 0 },
  ];
  const raw: SkeletalMesh["raw"] = {
    points: [position, { x: 1, y: 0, z: 1 }, { x: 0, y: 1, z: 1 }],
    wedges: [0, 1, 2].map((vertex) => ({ vertex, u: 0, v: 0 })),
    faces: [{ wedges: [0, 1, 2], material: 2, auxMaterial: 0, smoothingGroups: 1 }],
    influences: [0, 1, 2].map((vertex) => ({ vertex, bone: 0, weight: 1 })),
    collapseWedges: [], faceLevels: [],
  };
  const mesh = { bones, raw };
  const merged = mergeSkeletalMeshParts([{ mesh }, { mesh, material: 3, boneRemap: new Map([[0, 1]]) }]);
  assert.deepEqual(merged.faces.map(({ wedges, material }) => [wedges, material]), [[[0, 1, 2], 2], [[3, 4, 5], 3]]);
  assert.deepEqual(merged.wedges.map(({ vertex }) => vertex), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(merged.influences.map(({ vertex, bone }) => [vertex, bone]), [[0, 0], [1, 0], [2, 0], [3, 1], [4, 1], [5, 1]]);
  const shifted = structuredClone(mesh);
  shifted.bones[0].position = { x: 1, y: 0, z: 1 };
  assert.throws(() => mergeSkeletalMeshParts([{ mesh }, { mesh: shifted }]), /bind pose/);
  assert.throws(() => mergeSkeletalMeshParts([{ mesh, boneRemap: new Map([[0, 2]]) }]), /bone remapping/);
});
