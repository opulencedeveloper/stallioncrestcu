import { ClientSession } from "mongoose";
import config from "../config";
import { randomCode } from "../utils/random-code";
import Staff from "./entity";
import { Permission, StaffRole, StaffStatus } from "./enum";
import { INewStaff, StaffDocument } from "./interface";

class StaffService {
  async findActiveById(staffId: string, session?: ClientSession): Promise<StaffDocument | null> {
    return Staff.findOne({ _id: staffId, status: StaffStatus.Active }, null, { session });
  }

  async findByEmail(email: string): Promise<StaffDocument | null> {
    return Staff.findOne({ email: email.toLowerCase() });
  }

  async findByEmailForSignIn(email: string): Promise<StaffDocument | null> {
    return Staff.findOne({ email: email.toLowerCase() }).select("+passwordHash +mfa");
  }

  // Seed script only. Two-factor is not set up yet: the first sign-in
  // forces it.
  async create(input: INewStaff): Promise<StaffDocument> {
    return Staff.create({ ...input, publicId: this.newPublicId() });
  }

  // Staff from before Phase 6B get a public id from the seed or at their
  // next sign-in (D78). True when one was given now.
  async ensurePublicId(staffId: string): Promise<boolean> {
    const result = await Staff.updateOne({ _id: staffId, publicId: null }, { $set: { publicId: this.newPublicId() } }, { timestamps: false });
    return result.modifiedCount === 1;
  }

  // The seed only (owner, 2026-12-21): a staff member's name, when it is
  // still exactly the old one.
  async replaceName(staffId: string, from: string, to: string): Promise<boolean> {
    const result = await Staff.updateOne({ _id: staffId, name: from }, { $set: { name: to } }, { timestamps: false });
    return result.modifiedCount === 1;
  }

  async findByPublicId(publicId: string): Promise<StaffDocument | null> {
    return Staff.findOne({ publicId });
  }

  private newPublicId() {
    return randomCode(config.accounts.publicIdAlphabet, config.staff.audit.publicIdLength);
  }

  async recordSignIn(staffId: string) {
    await Staff.updateOne({ _id: staffId }, { $set: { lastSignInAt: new Date() } });
  }

  can(role: StaffRole, permission: Permission) {
    return config.staff.rolePermissions[role]?.includes(permission) ?? false;
  }
}

export const staffService = new StaffService();
