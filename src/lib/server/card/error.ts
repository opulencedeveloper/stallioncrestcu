import { CardRefusal, PinProblem } from "./enum";

export class CardRefused extends Error {
  constructor(
    public readonly reason: CardRefusal,
    public readonly problem?: PinProblem,
  ) {
    super(reason);
    this.name = "CardRefused";
  }
}
