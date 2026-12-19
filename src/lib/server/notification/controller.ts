import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { NotificationScope } from "./enum";
import { notificationService } from "./service";

class NotificationController {
  // The center, or with scope "security" the Security page's own list.
  public async list(memberId: string, query: { before?: string; scope?: NotificationScope }) {
    const page = await notificationService.list(memberId, query);
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: page.notifications.length ? "Notifications found." : "No notifications.",
      data: page,
    });
  }

  public async unreadCount(memberId: string) {
    const unreadCount = await notificationService.unreadCount(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Unread notifications counted.", data: { unreadCount } });
  }

  public async get(memberId: string, id: string) {
    const notification = await notificationService.get(memberId, id);
    if (!notification) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Notification found.", data: { notification } });
  }

  // Ids of other members' notifications are simply not matched.
  public async markRead(memberId: string, ids: string[]) {
    const marked = await notificationService.markRead(memberId, ids);
    return this.marked(memberId, marked);
  }

  public async markAllRead(memberId: string, through: string) {
    const marked = await notificationService.markAllRead(memberId, through);
    return this.marked(memberId, marked);
  }

  private async marked(memberId: string, marked: number) {
    const unreadCount = await notificationService.unreadCount(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Marked as read.", data: { marked, unreadCount } });
  }
}

export const notificationController = new NotificationController();
