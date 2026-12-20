import { accountNames } from "@/resources/accounts";
import { holdFromOtherBank, holdKindNames, staffMemberContent as t } from "@/resources/staff-members";
import { Account } from "@/types/account";
import { StaffHold } from "@/types/staff";
import { formatLongDate } from "@/utils/date";
import { HoldKind } from "@/utils/enum";

// "checking ••••1234", as the dialog sentences say it.
export const accountWords = (account: Pick<Account, "type" | "maskedNumber">) => `${accountNames[account.type].toLowerCase()} ${account.maskedNumber}`;

// What a hold is, in words: a transfer's hold says which way it goes.
export const holdKindWords = (hold: Pick<StaffHold, "kind" | "fromOtherBank">) => (hold.kind === HoldKind.AchPending && hold.fromOtherBank ? holdFromOtherBank : holdKindNames[hold.kind]);

// "Until Wednesday, March 10, 2027" or "Until it's released".
export const holdUntilWords = (releaseOn: string | null) => (releaseOn ? t.until(formatLongDate(releaseOn)) : t.untilReleased);

// Holds that only their transfer may end (D70).
export const endsWithTransfer = (hold: Pick<StaffHold, "kind">) => [HoldKind.AchPending, HoldKind.BillpayPending, HoldKind.CardPending].includes(hold.kind);
