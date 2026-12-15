import Device from "./entity";

// Browsers a member has signed in from. Written only after a completed
// sign-in or email verification, because a record here lets that browser
// show the member's security emails in its demo inbox (D26).
class DeviceService {
  // True when the browser was not known before. One atomic upsert, so two
  // sign-ins at once report a new browser once.
  async remember(memberId: string, deviceIdHash: string, label: string): Promise<boolean> {
    const now = new Date();
    const result = await Device.updateOne(
      { memberId, deviceIdHash },
      { $set: { lastSeenAt: now, label }, $setOnInsert: { firstSeenAt: now } },
      { upsert: true },
    );
    return result.upsertedCount === 1;
  }

  async isKnown(memberId: string, deviceIdHash: string): Promise<boolean> {
    return (await Device.exists({ memberId, deviceIdHash })) !== null;
  }
}

export const deviceService = new DeviceService();
