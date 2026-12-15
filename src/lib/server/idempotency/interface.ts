// What was asked under a key, and the first answer to it (D39).
export interface IIdempotencyKey {
  // Whose key it is: two members can use the same one.
  scope: string;
  key: string;
  requestHash: string;
  responseStatus: number;
  responseBody: unknown;
  createdAt: Date;
  expiresAt: Date;
}

export interface IStoredAnswer {
  status: number;
  body: unknown;
}
