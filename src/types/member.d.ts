// Mirrors IMemberProfileDto in src/lib/server/member/interface.ts.
export interface MemberProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  memberNumber: string;
  memberSince: string;
}

export interface MemberState {
  profile: MemberProfile | null;
  error: string | null;
}

export interface DemoInboxMessage {
  id: string;
  to: string;
  subject: string;
  text: string;
  sentAt: string;
}
