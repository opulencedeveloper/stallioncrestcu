import { CardStatus } from "@/utils/enum";

// Mirrors ICardDto in src/lib/server/card/interface.ts: never more than
// the last 4.
export interface MemberCard {
  id: string;
  last4: string;
  maskedNumber: string;
  expMonth: number;
  expYear: number;
  nameOnCard: string;
  status: CardStatus;
  hasPin: boolean;
  lostOn: string | null;
  accountId: string;
  accountMaskedNumber: string;
}

// Mirrors ICardListDto.
export interface CardList {
  current: MemberCard | null;
  lost: MemberCard[];
  needsCode: boolean;
}

// Mirrors ICardChange.
export interface CardChange {
  card: MemberCard;
  changed: boolean;
  replacement?: MemberCard | null;
}
