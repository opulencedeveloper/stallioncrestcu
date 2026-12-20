import { ROUTES } from "@/constants/routes";
import { MemberNotification } from "@/types/notification";
import { NotificationLinkType } from "@/utils/enum";

// Where a notification's one link goes (D55); null when what it was about
// isn't known (an alert from before Phase 5A that couldn't be matched).
export function notificationHref(link: MemberNotification["link"]): string | null {
  if (!link) return null;
  switch (link.type) {
    case NotificationLinkType.Card:
      return ROUTES.CARDS;
    case NotificationLinkType.Security:
      return ROUTES.SECURITY;
    case NotificationLinkType.Transfer:
      return link.id ? ROUTES.TRANSFER(link.id) : null;
    case NotificationLinkType.Schedule:
      return link.id ? ROUTES.SCHEDULE(link.id) : null;
    case NotificationLinkType.Account:
      return link.id ? ROUTES.ACCOUNT(link.id) : null;
    case NotificationLinkType.CheckDeposit:
      return link.id ? ROUTES.CHECK_DEPOSIT(link.id) : null;
    case NotificationLinkType.Dispute:
      return link.id ? ROUTES.DISPUTE(link.id) : null;
    case NotificationLinkType.Statement: {
      const [accountId, period] = link.id?.split("/") ?? [];
      return accountId && period ? ROUTES.STATEMENT(accountId, period) : null;
    }
    default:
      return null;
  }
}
