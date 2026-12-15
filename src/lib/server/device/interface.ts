import { Types } from "mongoose";

// A browser a member has signed in from (model only in Phase 1A; Phase 1B
// uses it for new-device alerts).
export interface IDevice {
  memberId: Types.ObjectId;
  // SHA-256 of the random id in the device cookie.
  deviceIdHash: string;
  label: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
}
