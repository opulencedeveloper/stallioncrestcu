import { PayeeRefusal } from "./enum";
import { IPayeeInUse } from "./interface";

export class PayeeRefused extends Error {
  constructor(
    public readonly reason: PayeeRefusal,
    public readonly details: IPayeeInUse & { description?: string } = {},
  ) {
    super(reason);
    this.name = "PayeeRefused";
  }
}
