export interface IRateLimit {
  // "<bucket>:<subject>", e.g. "signIn:203.0.113.7".
  key: string;
  count: number;
  resetAt: Date;
}
