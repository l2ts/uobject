import assert from "node:assert/strict";
import { test } from "node:test";
import { addName, setObjectProperties } from "@l2ts/upackage";
import { readMaterialGraph } from "../src/index.ts";
import { addObject, objectProperty, samplePackage } from "./package.ts";

test("material graphs retain branches, modifier properties, shared inputs and cycles", async () => {
  const pkg = samplePackage();
  const texture = addObject(pkg, "Color", "Texture");
  const opacity = addObject(pkg, "Alpha", "Texture");
  const modifier = addObject(pkg, "Motion", "TexPanner", [objectProperty("Material", texture), { name: "PanRate", type: "float", arrayIndex: 0, value: 0.25 }]);
  const shader = addObject(pkg, "Surface", "Shader", [objectProperty("Diffuse", modifier), objectProperty("Opacity", opacity), objectProperty("Specular", texture)]);
  setObjectProperties(pkg, texture, [objectProperty("FallbackMaterial", shader)]);
  const graph = await readMaterialGraph(pkg, shader);
  assert.equal(graph.nodes.length, 4);
  const root = graph.nodes[graph.root];
  const pan = graph.nodes[root.inputs.Diffuse];
  assert.equal(pan.type, "TexPanner");
  assert.equal(pan.properties.find((p) => p.name === "PanRate")!.value, 0.25);
  assert.equal(pan.inputs.Material, root.inputs.Specular);
  assert.equal(graph.nodes[pan.inputs.Material].inputs.FallbackMaterial, graph.root);
  assert.notEqual(root.inputs.Diffuse, root.inputs.Opacity);
  await assert.rejects(readMaterialGraph(pkg, shader, { maxNodes: 2 }), /exceeds/);
});

test("material imports resolve through the caller and keep unresolved references", async () => {
  const pkg = samplePackage();
  const remote = samplePackage();
  const texture = addObject(remote, "Color", "Texture");
  pkg.imports.push({ classPackage: addName(pkg, "Engine"), className: addName(pkg, "Texture"), outer: 0, name: addName(pkg, "External") });
  const graph = await readMaterialGraph(pkg, -1, { resolveImport: () => ({ pkg: remote, ref: texture }) });
  assert.equal(graph.nodes[graph.root].resolved, false);
  assert.equal(graph.nodes[graph.nodes[graph.root].inputs.Resolved].asset.pkg, remote);
  assert.equal((await readMaterialGraph(pkg, -1)).nodes.length, 1);
  await assert.rejects(readMaterialGraph(pkg, 0), /Invalid material reference/);
});
