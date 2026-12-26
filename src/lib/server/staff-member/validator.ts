import Joi from "joi";
import config from "../config";
import { MemberDeleteReason, MemberLockReason, MemberRevokeReason, MemberUnlockReason } from "../member/enum";
import { BaseValidator } from "../utils/validator";
import { QUERY_HELP } from "./service";
import { IDeleteMemberInput, ILockMemberInput, IMemberSearchQuery, IRevokeSessionsInput, IUnlockMemberInput } from "./interface";

const REASON = "Choose a reason";
const NOTE_NEEDED = "Add a note when the reason is Other";
const { maxNoteLength } = config.staff.holds;

// Staff requests about a member (D67, D71, D73). Unknown fields refused.
class StaffMemberValidator extends BaseValidator {
  private searchSchema = Joi.object<IMemberSearchQuery>({
    q: Joi.string().trim().max(config.staff.members.maxQueryLength).required().messages({ "any.required": QUERY_HELP, "string.empty": QUERY_HELP, "string.max": QUERY_HELP, "string.base": QUERY_HELP }),
    cursor: Joi.string().max(600).messages({ "string.base": "That page doesn't exist", "string.max": "That page doesn't exist" }),
  });

  private emptySchema = Joi.object({});

  private reasonField = (values: string[]) =>
    Joi.string()
      .valid(...values)
      .required()
      .messages({ "any.required": REASON, "any.only": REASON, "string.base": REASON, "string.empty": REASON });

  // Staff only. "other" needs one.
  private noteField = Joi.string()
    .trim()
    .allow("", null)
    .max(maxNoteLength)
    .when("reason", { is: "other", then: Joi.string().trim().required().invalid("", null).messages({ "any.required": NOTE_NEEDED, "any.invalid": NOTE_NEEDED, "string.empty": NOTE_NEEDED }) })
    .messages({ "string.max": `Keep the note under ${maxNoteLength} characters`, "string.base": "The note must be text" });

  private lockSchema = Joi.object<ILockMemberInput>({ reason: this.reasonField(Object.values(MemberLockReason)), note: this.noteField });

  private unlockSchema = Joi.object<IUnlockMemberInput>({ reason: this.reasonField(Object.values(MemberUnlockReason)), note: this.noteField });

  private revokeSchema = Joi.object<IRevokeSessionsInput>({ reason: this.reasonField(Object.values(MemberRevokeReason)), note: this.noteField });

  private deleteSchema = Joi.object<IDeleteMemberInput>({ reason: this.reasonField(Object.values(MemberDeleteReason)) });

  validateSearch(data: unknown) {
    return this.validate(this.searchSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateLock(data: unknown) {
    return this.validate(this.lockSchema, data);
  }

  validateUnlock(data: unknown) {
    return this.validate(this.unlockSchema, data);
  }

  validateDelete(data: unknown) {
    return this.validate(this.deleteSchema, data);
  }

  validateRevoke(data: unknown) {
    return this.validate(this.revokeSchema, data);
  }
}

export const staffMemberValidator = new StaffMemberValidator();
