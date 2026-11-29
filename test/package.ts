import { addName, writeProperties, type Package, type Property } from "@l2ts/upackage";

export const samplePackage = (): Package => {
  const pkg: Package = { version: 117, licensee: 0, flags: 0, guid: new Uint8Array(16), generations: [], names: [], imports: [], exports: [], trailer: new Uint8Array() };
  addName(pkg, "None");
  return pkg;
};

export const addObject = (pkg: Package, name: string, type: string, properties: Property[] = []) => {
  pkg.imports.push({ classPackage: addName(pkg, "Core"), className: addName(pkg, "Class"), outer: 0, name: addName(pkg, type) });
  pkg.exports.push({ class: -pkg.imports.length, super: 0, outer: 0, name: addName(pkg, name), flags: 0, data: writeProperties(pkg, properties) });
  return pkg.exports.length;
};

export const objectProperty = (name: string, value: number): Property => ({ name, type: "object", arrayIndex: 0, value });
