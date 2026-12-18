import { DELETE as removeRoute, PUT as renameRoute } from "@/app/api/v1/payees/[id]/route";
import { GET as billerList } from "@/app/api/v1/payees/billers/route";
import { GET as payeeList, POST as addRoute } from "@/app/api/v1/payees/route";
import type { IBillerDto, IPayeeDto } from "@/lib/server/payee/interface";
import { call, type CallOptions } from "./http";
import type { Payer } from "./transfers";

// Which invented account gives which result (README.md).
export const DELIVERED = ["velmorra-electric", "4410"] as const;
export const NO_ACCOUNT_THERE = ["corvaline-mobile", "3304"] as const; // R03, after delivery
export const CLOSED_THERE = ["ombrevale-card-services", "5512"] as const; // R02, after delivery

const as = (who: Payer) => ({ jar: who.jar, ip: who.ip });

export async function addPayee(who: Payer, [billerId, accountId]: readonly [string, string] = DELIVERED, body: object = {}, extra: Partial<CallOptions> = {}) {
  const answer = await call(addRoute, "/api/v1/payees", { method: "POST", body: { billerId, accountId, ...body }, ...as(who), ...extra });
  return { ...answer, payee: (answer.body.data as { payee?: IPayeeDto } | null)?.payee as IPayeeDto };
}
export const payeesOf = async (who: Payer) => ((await call(payeeList, "/api/v1/payees", as(who))).body.data as { payees: IPayeeDto[] }).payees;
export const billersFor = async (who: Payer) => ((await call(billerList, "/api/v1/payees/billers", as(who))).body.data as { billers: IBillerDto[] }).billers;
export const renamePayee = (who: Payer, id: string, body: unknown, extra: Partial<CallOptions> = {}) =>
  call(renameRoute, `/api/v1/payees/${id}`, { method: "PUT", body, params: { id }, ...as(who), ...extra });
export const removePayee = (who: Payer, id: string, extra: Partial<CallOptions> = {}) =>
  call(removeRoute, `/api/v1/payees/${id}`, { method: "DELETE", params: { id }, ...as(who), ...extra });
