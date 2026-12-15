import Joi from "joi";
import { BaseValidator } from "../utils/validator";

// The demo inbox takes no query parameters; any one sent is refused.
class DemoInboxValidator extends BaseValidator {
  private listQuerySchema = Joi.object({});

  validateListQuery(data: unknown) {
    return this.validate(this.listQuerySchema, data);
  }
}

export const demoInboxValidator = new DemoInboxValidator();
