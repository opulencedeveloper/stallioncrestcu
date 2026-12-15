import { accountController } from "../account/controller";
import { accountService } from "../account/service";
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
    const statement = account && (await statementService.get(account, period));
    const member = statement && (await memberService.findById(memberId));
    if (!account || !statement || !member) return utils.notFound();
    const { id, type, maskedNumber } = accountController.toDto(account);
    const data: IStatementDto = { ...statement, account: { id, type, maskedNumber }, memberName: `${member.firstName} ${member.lastName}` };
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Statement found.", data });
  }
}

export const statementController = new StatementController();
