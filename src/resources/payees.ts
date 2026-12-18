import { MAX_PAYEE_NICKNAME_LENGTH, TRANSFER_LIMITS } from "@/constants/transfers";
import { formatWeekday } from "@/utils/date";
import { BillerCategory, MoveKind } from "@/utils/enum";
import { formatCents } from "@/utils/money";

const { perTransferCents, perDayCents } = TRANSFER_LIMITS[MoveKind.BillPay];

export const billerCategoryNames: Record<BillerCategory, string> = {
  [BillerCategory.Electricity]: "Electricity",
  [BillerCategory.Water]: "Water",
  [BillerCategory.Phone]: "Phone",
  [BillerCategory.Internet]: "Internet",
  [BillerCategory.CreditCard]: "Credit card",
  [BillerCategory.Insurance]: "Insurance",
  [BillerCategory.Rent]: "Rent",
};

// The payees page and adding one (D52).
export const payeesContent = {
  title: "Payees",
  intro: "Who you pay bills to. The billers are made up, like everything here.",
  loading: "Loading your payees",
  empty: "You haven't added a payee yet.",
  add: "Add a payee",
  full: (max: number) => `You can have up to ${max} payees. Remove one to add another.`,
  account: (maskedNumber: string) => `Account ${maskedNumber}`,
  nickname: "Nickname",
  editNickname: "Edit nickname",
  addNickname: "Add nickname",
  save: "Save",
  cancel: "Cancel",
  remove: "Remove",
  removeTitle: "Remove this payee?",
  removeBody: (name: string) => `${name} can't be paid any more. Payments you already made stay in your list. You can add it again later.`,
  keep: "Keep it",
  confirm: "Remove payee",
  removed: "The payee was removed.",
  renamed: "The nickname is saved.",

  newTitle: "Add a payee",
  newIntro: "Choose what kind of bill, the biller, and one of its accounts. You choose from a list: nobody types a name or an account number.",
  category: "Kind of bill",
  biller: "Biller",
  billerAccount: "Account",
  isAdded: "added already",
  nicknameOptional: "Nickname (optional)",
  nicknameHint: `Only you see it. Up to ${MAX_PAYEE_NICKNAME_LENGTH} characters.`,
  billersLoading: "Loading billers",
  submit: "Add payee",
  submitting: "Adding…",
  back: "Payees",
  backToPayment: "Back to the payment",
  errors: { category: "Choose a kind of bill", billerId: "Choose a biller", accountId: "Choose an account" },
};

// "Pay a bill" on Move money (D53).
export const billPayContent = {
  payee: "Pay to",
  addAnother: "Add another payee",
  nonePayees: "Add a payee first. You choose the biller from a list: no account number is asked for.",
  addPayee: "Add a payee",
  loading: "Loading your payees",
  fromHint: "Bills are paid from checking.",
  noChecking: "You need an open checking account to pay a bill.",
  limit: `Up to ${formatCents(perTransferCents)} a payment and ${formatCents(perDayCents)} a day.`,
  send: "Pay bill",
  doneBody: "It's pending. The amount is on hold until it leaves.",
  delivered: "Delivered by",
  then: (settlesOn: string) =>
    `Until then the amount is on hold. At 4:00 PM ET that day it leaves your account, and it is delivered by ${formatWeekday(settlesOn)}. You can cancel it until it leaves.`,
  errors: {
    payee: "Choose who to pay",
    limit: `You can pay up to ${formatCents(perTransferCents)} at a time.`,
    dayLimit: (leftCents: number) => `You can pay bills up to ${formatCents(perDayCents)} a day. You have ${formatCents(leftCents)} left today.`,
  },
};
