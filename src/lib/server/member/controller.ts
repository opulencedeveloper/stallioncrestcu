import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { memberApplicationService } from "./application";
import { IIdentityDetails, IMemberDetailsDto, IMemberProfileDto, MemberDocument } from "./interface";
import { memberService } from "./service";

// The same for a failed check and a number in use, so nobody learns from it
// that a number belongs to a member (D98).
const DETAILS_REFUSED = "We can't accept these details online.";

class MemberController {
  // The signed-in member's own profile. Nothing here is money.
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

  public async details(memberId: string) {
    const member = await memberService.findById(memberId);
    if (!member) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Details found.", data: { details: this.toDetailsDto(member) } });
  }

  public async addDetails(memberId: string, sessionId: string, identity: IIdentityDetails) {
    const refusal = await memberApplicationService.addDetails(memberId, sessionId, identity);
    if (refusal === "present") return utils.customResponse({ status: 409, message: MessageResponse.Error, description: "Your details are already complete.", data: null });
    if (refusal) return utils.customResponse({ status: 422, message: MessageResponse.Error, description: DETAILS_REFUSED, data: null });
    const member = await memberService.findById(memberId);
    return utils.customResponse({ status: 201, message: MessageResponse.Success, description: "Your details are saved.", data: { details: this.toDetailsDto(member!) } });
  }

  private toDetailsDto(member: MemberDocument): IMemberDetailsDto {
    return {
      firstName: member.firstName,
      lastName: member.lastName,
      email: member.email,
      phone: member.phone,
      address: memberService.addressDto(member),
      identity: memberService.identityDto(member),
    };
  }

  private toProfileDto(member: MemberDocument): IMemberProfileDto {
    return {
      id: member.id,
      email: member.email,
      firstName: member.firstName,
      lastName: member.lastName,
      memberNumber: memberService.memberNumber(member),
      memberSince: member.createdAt.toISOString(),
      needsDetails: !member.ssn,
    };
  }
}

export const memberController = new MemberController();
