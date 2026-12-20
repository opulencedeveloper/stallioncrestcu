import { ClientSession } from "mongoose";
import config from "../config";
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
    return Staff.create(input);
  }

  async recordSignIn(staffId: string) {
    await Staff.updateOne({ _id: staffId }, { $set: { lastSignInAt: new Date() } });
  }

  can(role: StaffRole, permission: Permission) {
    return config.staff.rolePermissions[role]?.includes(permission) ?? false;
  }
}

export const staffService = new StaffService();
