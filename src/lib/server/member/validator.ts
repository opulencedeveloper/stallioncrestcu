import Joi from "joi";
import { BaseValidator } from "../utils/validator";
import { identityFields } from "./identity-fields";
import { IIdentityDetails } from "./interface";

class MemberValidator extends BaseValidator {
  // The reads take no query parameters.
  private emptySchema = Joi.object({});

  private identitySchema = Joi.object<IIdentityDetails>(identityFields);

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateIdentity(data: unknown) {
    return this.validate(this.identitySchema, data);
  }
}

export const memberValidator = new MemberValidator();
