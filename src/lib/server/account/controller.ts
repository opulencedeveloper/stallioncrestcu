import { interestService } from "../interest/service";
import { utils } from "../utils";
import { calendarDate } from "../utils/calendar-date";
import { MessageResponse } from "../utils/enum";
import { AccountType } from "./enum";
import { AccountDocument, IAccountDto } from "./interface";
import { accountService } from "./service";

class AccountController {
  public async list(memberId: string) {
    const accounts = await accountService.listForMember(memberId);
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Accounts found.",
      // The credit union's date, so no page goes by the visitor's clock (D49).
      data: { accounts: accounts.map((account) => this.toDto(account)), today: calendarDate.today() },
    });
  }

  public async get(memberId: string, accountId: string) {
    const account = await accountService.findForMember(memberId, accountId);
    if (!account) return utils.notFound();
    // Savings also has its interest (D57).
    const interest = account.type === AccountType.Savings ? await interestService.summary(account) : null;
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Account found.", data: { ...this.toDto(account), interest } });
  }

  public async setOverdraftProtection(memberId: string, sessionId: string, accountId: string, enabled: boolean) {
    const account = await accountService.setOverdraftProtection(memberId, accountId, enabled, sessionId);
    if (!account) return utils.notFound();
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: enabled ? "Overdraft protection is on." : "Overdraft protection is off.",
      data: this.toDto(account),
    });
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
      overdraftProtection: account.type === AccountType.Checking ? Boolean(account.overdraftProtection) : null,
      openedOn: account.openedOn,
      certificate: account.certificate ? { maturesOn: account.certificate.maturesOn, closedOn: account.certificate.closedOn } : null,
    };
  }
}

export const accountController = new AccountController();
