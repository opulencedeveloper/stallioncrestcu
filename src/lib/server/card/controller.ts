import { NextRequest, NextResponse } from "next/server";
import { AuditAction, AuditOutcome } from "../audit/enum";
import { CONFIRM_FAILURE_MESSAGE } from "../auth/constant";
import { authService } from "../auth/service";
import config from "../config";
import { mfaService } from "../mfa/service";
import { notificationService } from "../notification/service";
import { SessionSubjectType } from "../session/enum";
import { utils } from "../utils";
import { MemberSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { CardRefusal, CardStatus, PinProblem } from "./enum";
import { CardRefused } from "./error";
import { IPinBody } from "./interface";
import { cardRules } from "./rules";
import { cardService } from "./service";

// Each refused PIN says what is wrong, under its field. Never the PIN.
const PIN_PROBLEMS: Record<PinProblem, { field: "pin" | "pinAgain"; message: string }> = {
  [PinProblem.NotFourDigits]: { field: "pin", message: "Enter 4 digits." },
  [PinProblem.Mismatch]: { field: "pinAgain", message: "The two PINs aren't the same." },
  [PinProblem.AllSame]: { field: "pin", message: "Choose a PIN that isn't the same digit four times." },
  [PinProblem.Straight]: { field: "pin", message: "Choose a PIN that isn't a run of digits, such as 1234 or 9876." },
  [PinProblem.LastFour]: { field: "pin", message: "Choose a PIN that isn't your card's last 4 digits." },
};

const REFUSALS: Record<Exclude<CardRefusal, CardRefusal.NotFound | CardRefusal.WeakPin>, { status: number; description: string }> = {
  [CardRefusal.Lost]: { status: 409, description: "This card is reported lost. It can't be used or changed again." },
  [CardRefusal.TooManyReports]: { status: 429, description: `You can report at most ${config.cards.maxLostReportsPerDay} cards lost a day. Try again tomorrow.` },
  [CardRefusal.NotConfirmed]: { status: 400, description: CONFIRM_FAILURE_MESSAGE },
  [CardRefusal.CodeRequired]: { status: 400, description: "Enter the 6-digit code from your authenticator app." },
};

class CardController {
  public async list(memberId: string) {
    const cards = await cardService.list(memberId, await this.needsCode(memberId));
    return this.success(cards.current ? "Cards found." : "No card yet.", cards);
  }

  public async get(memberId: string, id: string) {
    const card = await cardService.get(memberId, id);
    if (!card) return utils.notFound();
    return this.success("Card found.", { card });
  }

  public async setFrozen({ memberId, sessionId }: MemberSession, id: string, frozen: boolean) {
    return this.refusable(async () => {
      const result = await cardService.setFrozen({ memberId, sessionId }, id, frozen);
      const description = frozen
        ? result.changed ? "Your card is frozen." : "Your card was already frozen."
        : result.changed ? "Your card is active again." : "Your card was already active.";
      return this.success(description, result);
    });
  }

  public async reportLost({ memberId, sessionId }: MemberSession, id: string) {
    return this.refusable(async () => {
      const { notificationId, ...result } = await cardService.reportLost({ memberId, sessionId }, id);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      const description = result.changed ? "Your card is reported lost. Your new card is ready." : "This card was already reported lost. Your new card is ready.";
      return this.success(description, result);
    });
  }

  // The card first (another member's is not found, without a password
  // check), then the PIN rules, then the password and code: a weak PIN
  // never costs a try toward the lock.
  public async setPin(session: MemberSession, id: string, body: IPinBody, req: NextRequest) {
    return this.refusable(async () => {
      const card = await cardService.findForMember(session.memberId, id);
      if (!card) throw new CardRefused(CardRefusal.NotFound);
      if (card.status === CardStatus.Lost) throw new CardRefused(CardRefusal.Lost);
      const problem = cardRules.pinProblem(body.pin, body.pinAgain, card.last4);
      if (problem) throw new CardRefused(CardRefusal.WeakPin, problem);
      const needsCode = await this.needsCode(session.memberId);
      if (needsCode && !body.code) throw new CardRefused(CardRefusal.CodeRequired);
      const { member, reason } = await authService.confirmMember(session.memberId, body.password, needsCode ? body.code! : null, req);
      if (!member) {
        await cardService.audit(session, AuditAction.CardPinFailure, card, undefined, {}, AuditOutcome.Failure, reason ?? "not_confirmed");
        throw new CardRefused(CardRefusal.NotConfirmed);
      }
      const { card: updated, notificationId } = await cardService.setPin(session, id, body.pin, body.pinAgain);
      await notificationService.sendEmailSoon(notificationId);
      return this.success(card.pinSetAt ? "Your PIN is changed." : "Your PIN is set.", { card: updated });
    });
  }

  private async needsCode(memberId: string) {
    return Boolean((await mfaService.get(SessionSubjectType.Member, memberId))?.enabled);
  }

  private async refusable(work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof CardRefused)) throw error;
      if (error.reason === CardRefusal.NotFound) return utils.notFound();
      if (error.reason === CardRefusal.WeakPin) {
        const { field, message } = PIN_PROBLEMS[error.problem!];
        return utils.customResponse({ status: 400, message: MessageResponse.Error, description: message, data: [{ field, message }] });
      }
      const { status, description } = REFUSALS[error.reason];
      return utils.customResponse({ status, message: MessageResponse.Error, description, data: { reason: error.reason } });
    }
  }

  private success<T>(description: string, data: T) {
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description, data });
  }
}

export const cardController = new CardController();
