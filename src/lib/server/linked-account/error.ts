import { LinkedAccountRefusal } from "./enum";

export class LinkedAccountRefused extends Error {
  constructor(public readonly reason: LinkedAccountRefusal) {
    super(reason);
    this.name = "LinkedAccountRefused";
  }
}
