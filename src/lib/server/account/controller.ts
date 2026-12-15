import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { AccountDocument, IAccountDto } from "./interface";
import { accountService } from "./service";

class AccountController {
  public async list(memberId: string) {
    const accounts = await accountService.listForMember(memberId);
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Accounts found.",
      data: { accounts: accounts.map((account) => this.toDto(account)) },
    });
  }

  public async get(memberId: string, accountId: string) {
    const account = await accountService.findForMember(memberId, accountId);
    if (!account) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Account found.", data: this.toDto(account) });
  }

  public toDto(account: AccountDocument): IAccountDto {
    return {
      id: account.publicId!,
      type: account.type,
      maskedNumber: accountService.maskedNumber(account),
      status: account.status,
      balanceCents: account.balanceCents,
      holdsCents: account.holdsCents,
      availableCents: account.balanceCents - account.holdsCents,
      interestRateBps: account.interestRateBps ?? null,
      openedOn: account.openedOn,
    };
  }
}

export const accountController = new AccountController();
