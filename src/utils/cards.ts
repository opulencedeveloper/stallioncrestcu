import { MemberCard } from "@/types/card";

// "03/31", as cardRules.expiry on the server.
export const cardExpiry = ({ expMonth, expYear }: Pick<MemberCard, "expMonth" | "expYear">) =>
  `${String(expMonth).padStart(2, "0")}/${String(expYear % 100).padStart(2, "0")}`;

// The PIN page's answer, shown once on the Cards page it goes back to.
// In memory only: gone with a reload.
let pending: string | null = null;
export const cardNotice = {
  set: (text: string) => {
    pending = text;
  },
  take: () => {
    const text = pending;
    pending = null;
    return text;
  },
};
