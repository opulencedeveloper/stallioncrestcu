import { NextRequest } from "next/server";
import { utils } from "../utils";
import { auth } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { demoInboxService } from "./service";

class DemoInboxController {
  // This browser's demo inbox (Q10, MEM-010). Without the inbox cookie it is
  // simply empty: there is nothing to look up and nothing to list.
  public async list(req: NextRequest) {
    const inboxTokenHash = auth.inboxTokenHash(req);
    const messages = inboxTokenHash ? await demoInboxService.listForInbox(inboxTokenHash) : [];
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: messages.length ? "Demo inbox messages." : "The demo inbox is empty.",
      data: { messages },
    });
  }
}

export const demoInboxController = new DemoInboxController();
