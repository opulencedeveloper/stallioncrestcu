import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";

class NotificationValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  private markReadSchema = Joi.object<{ ids: string[] }>({
    ids: Joi.array().items(Joi.string().hex().length(24)).min(1).max(config.notifications.maxListed).required(),
  });

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateMarkRead(data: unknown) {
    return this.validate(this.markReadSchema, data);
  }
}

export const notificationValidator = new NotificationValidator();
