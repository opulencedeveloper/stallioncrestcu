import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { NotificationScope } from "./enum";

const objectId = Joi.string().hex().length(24);

class NotificationValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  private listSchema = Joi.object<{ before?: string; scope?: NotificationScope }>({
    before: objectId.messages({ "string.hex": "This page doesn't exist", "string.length": "This page doesn't exist" }),
    scope: Joi.string().valid(...Object.values(NotificationScope)),
  });

  private markReadSchema = Joi.object<{ ids: string[] }>({
    ids: Joi.array().items(objectId).min(1).max(config.notifications.maxListed).required(),
  });

  private markAllSchema = Joi.object<{ through: string }>({
    through: objectId.required(),
  });

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateList(data: unknown) {
    return this.validate(this.listSchema, data);
  }

  validateMarkRead(data: unknown) {
    return this.validate(this.markReadSchema, data);
  }

  validateMarkAll(data: unknown) {
    return this.validate(this.markAllSchema, data);
  }
}

export const notificationValidator = new NotificationValidator();
