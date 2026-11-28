import { PackageError } from "@l2ts/upackage";

export class ObjectError extends PackageError {
  constructor(message: string, offset = -1) {
    super(message, offset);
    this.name = "ObjectError";
  }
}
