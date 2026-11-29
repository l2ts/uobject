import assert from "node:assert/strict";
import { test } from "node:test";
import { ArchiveError, Writer } from "@l2ts/farchive";
import { bspZoneAt, ObjectError, readBspModel, type BspZoneNode } from "../src/index.ts";
import { addObject, samplePackage } from "./package.ts";

const fixture = (options: { firstPoint?: number; pointCount?: number } = {}) => {
  const pkg = samplePackage();
  const ref = addObject(pkg, "Geometry", "Model");
  const w = new Writer();
  const vector = (x = 0, y = 0, z = 0) => {
    w.f32(x);
    w.f32(y);
    w.f32(z);
  };
  const plane = () => {
    vector(0, 0, 1);
    w.f32(0);
  };
  const sphere = (radius: number) => {
    vector();
    w.f32(radius);
  };
  w.bytes(pkg.exports[ref - 1]!.data);
  const propertiesEnd = w.length;

  vector();
  vector(1, 1, 1);
  w.u8(1);
  sphere(2);
  const boundsEnd = w.length;

  w.index(1);
  vector(0, 0, 1);
  w.index(options.pointCount ?? 3);
  vector();
  vector(1, 0, 0);
  vector(0, 1, 0);
  const pointsEnd = w.length;

  w.index(1);
  plane();
  w.u64(7n);
  w.u8(2);
  [0, 0, -1, -1, -1, -1, -1].forEach((value) => w.index(value));
  sphere(3);
  sphere(4);
  w.index(1);
  w.index(2);
  w.u8(3);
  [-1, -1, 5, 6, 7].forEach((value) => w.i32(value));

  w.index(1);
  w.index(0);
  w.u32(0x100);
  [0, 0, 0, 0, -1, 0].forEach((value) => w.index(value));
  plane();
  w.f32(32);
  const surfacesEnd = w.length;

  w.index(4);
  [options.firstPoint ?? 0, 1, 2, 99].forEach((point) => {
    w.index(point);
    w.index(-1);
  });
  w.u8(0xaa);
  pkg.exports[ref - 1]!.data = w.result();
  return { pkg, ref, boundaries: [propertiesEnd, boundsEnd, pointsEnd, surfacesEnd] };
};

for (const [version, licensee] of [[117, 0], [123, 18]]) {
  test(`reads model geometry for layout ${version}/${licensee}`, () => {
    const { pkg, ref } = fixture();
    Object.assign(pkg, { version, licensee });
    const model = readBspModel(pkg, ref);
    assert.deepEqual(model.bounds, { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 }, valid: true });
    assert.deepEqual(model.points, [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }]);
    assert.equal(model.nodes[0].zoneMask, 7n);
    assert.deepEqual(model.nodes[0].zones, [1, 2]);
    assert.equal(model.nodes[0].inclusiveSphere.radius, 4);
    assert.equal(model.nodes[0].lightMap, 7);
    assert.equal(model.surfaces[0].lightMapScale, 32);
    assert.deepEqual(model.trailingData, new Uint8Array([0xaa]));
    assert.equal(model.vertexPool[3].point, 99);
  });
}

test("rejects unsupported model layouts and truncated geometry pools", () => {
  const { pkg, ref, boundaries } = fixture();
  pkg.version = 129;
  assert.throws(() => readBspModel(pkg, ref), ObjectError);
  pkg.version = 117;
  const data = pkg.exports[ref - 1]!.data;
  for (const end of boundaries) {
    pkg.exports[ref - 1]!.data = data.subarray(0, end);
    assert.throws(() => readBspModel(pkg, ref), ArchiveError, `truncated at ${end}`);
  }
});

test("rejects invalid counts and live point references", () => {
  const badCount = fixture({ pointCount: -1 });
  assert.throws(() => readBspModel(badCount.pkg, badCount.ref), /Invalid model array length/);
  const badPoint = fixture({ firstPoint: 55 });
  assert.throws(() => readBspModel(badPoint.pkg, badPoint.ref), /missing point 55/);
});

test("finds the terminal zone using Unreal plane distances and side ordering", () => {
  const nodes: BspZoneNode[] = [
    { plane: [1, 0, 0, 10], back: -1, front: 1, zones: [0, 1] },
    { plane: [0, 0, 1, 20], back: -1, front: -1, zones: [2, 3] },
  ];
  assert.equal(bspZoneAt(nodes, { x: 9, y: 0, z: 25 }), 0);
  assert.equal(bspZoneAt(nodes, { x: 10, y: 0, z: 19 }), 2);
  assert.equal(bspZoneAt(nodes, { x: 10, y: 0, z: 20 }), 3);
  assert.equal(bspZoneAt(nodes, { x: NaN, y: 0, z: 20 }), undefined);
  assert.equal(bspZoneAt([], { x: 10, y: 0, z: 20 }), undefined);
  assert.equal(bspZoneAt([nodes[0]], { x: 10, y: 0, z: 20 }), undefined);
  assert.equal(bspZoneAt([{ ...nodes[0], front: 0 }], { x: 10, y: 0, z: 20 }), undefined);
});
