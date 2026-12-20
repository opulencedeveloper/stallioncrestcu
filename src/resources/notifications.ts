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
  // The bell's name says the count in words (D55, design.md §7). The
  // desktop bell shows the same words, so its name is what it shows.
  bell: (count: number) => (count === 0 ? "No unread notifications" : `${count} unread notification${count === 1 ? "" : "s"}`),
};

// The one link of a notification to what it is about (D55).
export const notificationLinks: Record<NotificationLinkType, string> = {
  [NotificationLinkType.Transfer]: "View the transfer",
  [NotificationLinkType.Schedule]: "View the schedule",
  [NotificationLinkType.Card]: "View your card",
  [NotificationLinkType.Account]: "View the account",
  [NotificationLinkType.Statement]: "View the statement",
  [NotificationLinkType.Security]: "Go to Security",
  [NotificationLinkType.CheckDeposit]: "View the check deposit",
  [NotificationLinkType.Dispute]: "View the dispute",
};
