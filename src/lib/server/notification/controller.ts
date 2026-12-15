import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { notificationService } from "./service";

class NotificationController {
  public async list(memberId: string) {
    const notifications = await notificationService.listForMember(memberId);
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: notifications.length ? "Security alerts found." : "No security alerts.",
      data: { notifications },
    });
  }

  // Ids of other members' alerts are simply not matched.
  public async markRead(memberId: string, ids: string[]) {
    const marked = await notificationService.markRead(memberId, ids);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Marked as read.", data: { marked } });
  }
}

export const notificationController = new NotificationController();
