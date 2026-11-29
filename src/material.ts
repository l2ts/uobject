import { className, objectProperties, path, type ObjectRef, type Package, type Property } from "@l2ts/upackage";
import { ObjectError } from "./error.ts";

export interface MaterialAsset {
  pkg: Package;
  ref: ObjectRef;
}

export interface MaterialNode {
  path: string;
  type: string;
  asset: MaterialAsset;
  resolved: boolean;
  properties: Property[];
  inputs: Record<string, number>;
}

export interface MaterialGraph {
  root: number;
  nodes: MaterialNode[];
}

export interface MaterialGraphOptions {
  resolveImport?: (asset: MaterialAsset) => MaterialAsset | null | Promise<MaterialAsset | null>;
  maxNodes?: number;
}

const inputs = new Set(["Diffuse", "Opacity", "Specular", "SpecularityMask", "SelfIllumination", "SelfIlluminationMask", "Detail", "BumpMap", "Material", "Texture", "Material1", "Material2", "Mask", "FallbackMaterial"]);

export async function readMaterialGraph(pkg: Package, ref: ObjectRef, options: MaterialGraphOptions = {}): Promise<MaterialGraph> {
  const maxNodes = options.maxNodes ?? 1024;
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1) throw new ObjectError("Material graph limit must be a positive integer");
  const nodes: MaterialNode[] = [];
  const visited = new Map<Package, Map<ObjectRef, number>>();
  const visit = async (source: MaterialAsset): Promise<number> => {
    if (!Number.isInteger(source.ref) || source.ref === 0 || (source.ref > 0 ? !source.pkg.exports[source.ref - 1] : !source.pkg.imports[-source.ref - 1])) throw new ObjectError(`Invalid material reference ${source.ref}`);
    let refs = visited.get(source.pkg);
    if (!refs) visited.set(source.pkg, refs = new Map());
    const cached = refs.get(source.ref);
    if (cached !== undefined) return cached;
    if (nodes.length >= maxNodes) throw new ObjectError(`Material graph exceeds ${maxNodes} nodes`);
    const id = nodes.length;
    refs.set(source.ref, id);
    const node: MaterialNode = { path: path(source.pkg, source.ref), type: className(source.pkg, source.ref), asset: source, resolved: source.ref > 0, properties: [], inputs: {} };
    nodes.push(node);
    if (source.ref < 0) {
      const resolved = await options.resolveImport?.(source);
      if (resolved) node.inputs.Resolved = await visit(resolved);
      return id;
    }
    node.properties = objectProperties(source.pkg, source.ref).properties;
    for (const property of node.properties) {
      if (property.type === "object" && property.value !== 0 && inputs.has(property.name)) node.inputs[property.name] = await visit({ pkg: source.pkg, ref: property.value });
    }
    return id;
  };
  return { root: await visit({ pkg, ref }), nodes };
}
