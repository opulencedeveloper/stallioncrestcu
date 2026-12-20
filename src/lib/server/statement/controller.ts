import { accountController } from "../account/controller";
import { AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { feeService } from "../fee/service";
import { interestService } from "../interest/service";
import { memberService } from "../member/service";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { IStatementDto } from "./interface";
import { statementService } from "./service";

class StatementController {
  public async list(memberId: string, accountId: string) {
    const account = await accountService.findForMember(memberId, accountId);
    if (!account) return utils.notFound();
    const statements = (await statementService.list(account)).reverse();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Statements found.", data: { statements } });
  }

  public async get(memberId: string, accountId: string, period: string) {
    const account = await accountService.findForMember(memberId, accountId);
    const data = account && (await this.build(account, memberId, period));
    if (!data) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Statement found.", data });
  }

  // The same statement for the member and for staff (D68); null for a month
  // without one.
  public async build(account: AccountDocument, memberId: string, period: string): Promise<IStatementDto | null> {
    const statement = await statementService.get(account, period);
    const member = statement && (await memberService.findById(memberId));
    if (!statement || !member) return null;
    const { id, type, maskedNumber } = accountController.toDto(account);
    // What the month earned in interest (savings, D57; a certificate the
    // same, with its final posting in the month it closed, D62) or its fee
    // decision (checking, D58).
    const interest = type === AccountType.Savings || type === AccountType.Certificate ? await interestService.forStatement(account, period) : null;
    const fee = type === AccountType.Checking ? await feeService.forStatement(account, period) : null;
    return { ...statement, account: { id, type, maskedNumber }, memberName: `${member.firstName} ${member.lastName}`, interest, fee };
  }
}

export const statementController = new StatementController();
