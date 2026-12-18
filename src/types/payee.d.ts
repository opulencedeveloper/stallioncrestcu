import { BillerCategory } from "@/utils/enum";

// Mirrors IPayeeDto in src/lib/server/payee/interface.ts.
export interface Payee {
  id: string;
  billerName: string;
  category: BillerCategory;
  maskedNumber: string;
  nickname: string | null;
}

// Mirrors IBillerDto.
export interface Biller {
  id: string;
  name: string;
  category: BillerCategory;
  accounts: { id: string; maskedNumber: string; isAdded: boolean }[];
}

export interface PayeeRowProps {
  payee: Payee;
  // With the words to show.
  onChanged: (text: string) => void;
}
