// The entries of a month don't add up. Never shown to anyone: the route
// answers 500 and ledger:verify says where the mistake is.
export class StatementError extends Error {
  constructor(period: string) {
    super(`The statement for ${period} does not add up`);
    this.name = "StatementError";
  }
}
