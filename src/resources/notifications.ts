import { NotificationLinkType } from "@/utils/enum";

export const notificationsContent = {
  title: "Notifications",
  intro: "Everything we told you about your money, your card and your sign-ins, newest first.",
  loading: "Loading notifications",
  loadingOne: "Loading the notification",
  empty: "No notifications yet.",
  showMore: "Show more",
  loadingMore: "Loading…",
  markAll: "Mark all as read",
  marking: "Marking…",
  allRead: "All notifications are marked as read.",
  unread: "Unread",
  read: "Read",
  all: "All notifications",
  // The bell's name says the count, for screen readers too.
  bell: (count: number) => (count === 0 ? "Notifications, none unread" : `Notifications, ${count} unread`),
  bellShort: "Notifications",
};

// The one link of a notification to what it is about (D55).
export const notificationLinks: Record<NotificationLinkType, string> = {
  [NotificationLinkType.Transfer]: "View the transfer",
  [NotificationLinkType.Schedule]: "View the schedule",
  [NotificationLinkType.Card]: "View your card",
  [NotificationLinkType.Account]: "View the account",
  [NotificationLinkType.Statement]: "View the statement",
  [NotificationLinkType.Security]: "Go to Security",
};
