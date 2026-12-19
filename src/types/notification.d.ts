import { NotificationLinkType } from "@/utils/enum";

// Mirrors INotificationDto in src/lib/server/notification/interface.ts.
export interface MemberNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  link: { type: NotificationLinkType; id: string | null } | null;
}

// Mirrors INotificationPageDto.
export interface NotificationPage {
  notifications: MemberNotification[];
  nextCursor: string | null;
  unreadCount: number;
}
