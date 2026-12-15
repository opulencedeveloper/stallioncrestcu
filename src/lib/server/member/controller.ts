import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { IMemberProfileDto, MemberDocument } from "./interface";
import { memberService } from "./service";

class MemberController {
  // The signed-in member's own profile. Accounts and balances arrive in
  // Phase 2; nothing here is money.
  public async me(memberId: string) {
    const member = await memberService.findById(memberId);
    if (!member) {
      return utils.customResponse({ status: 401, message: MessageResponse.Error, description: "Please sign in to continue.", data: null });
    }
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Profile found.",
      data: this.toProfileDto(member),
    });
  }

  private toProfileDto(member: MemberDocument): IMemberProfileDto {
    return {
      id: member.id,
      email: member.email,
      firstName: member.firstName,
      lastName: member.lastName,
      memberNumber: memberService.memberNumber(member),
      memberSince: member.createdAt.toISOString(),
    };
  }
}

export const memberController = new MemberController();
