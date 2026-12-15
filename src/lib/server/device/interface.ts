import { Types } from "mongoose";

// A browser a member has signed in from. Used for new-device alerts and to
// decide where security emails may appear (D26).
export interface IDevice {
  memberId: Types.ObjectId;
  // SHA-256 of the random id in the device cookie.
  deviceIdHash: string;
  label: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
}
