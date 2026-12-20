import { describe, expect, it } from "vitest";
import * as server from "@/lib/server/dispute/enum";
import * as reversal from "@/lib/server/reversal/enum";
import { AuditOutcome as ServerAuditOutcome } from "@/lib/server/audit/enum";
import { NotificationLinkType as ServerLinkType } from "@/lib/server/notification/enum";
import * as client from "@/utils/enum";

// The client keeps its own copy of the server enums it shows (CONVENTIONS
// §4): a copy that drifts would show a state in the wrong words.
describe("Phase 6B client enums mirror the server's", () => {
  it.each([
    ["ReversalStatus", reversal.ReversalStatus, client.ReversalStatus],
    ["ReversalReason", reversal.ReversalReason, client.ReversalReason],
    ["ReversalRejectReason", reversal.ReversalRejectReason, client.ReversalRejectReason],
    ["ReversalView", reversal.ReversalView, client.ReversalView],
    ["DisputeStatus", server.DisputeStatus, client.DisputeStatus],
    ["DisputeReason", server.DisputeReason, client.DisputeReason],
    ["DisputeOutcome", server.DisputeOutcome, client.DisputeOutcome],
    ["ProvisionalCreditReason", server.ProvisionalCreditReason, client.ProvisionalCreditReason],
    ["ResolveForMemberReason", server.ResolveForMemberReason, client.ResolveForMemberReason],
    ["ResolveForCreditUnionReason", server.ResolveForCreditUnionReason, client.ResolveForCreditUnionReason],
    ["DisputeAction", server.DisputeAction, client.DisputeAction],
    ["AuditOutcome", ServerAuditOutcome, client.AuditOutcome],
    // Its link to a dispute came in 6B on the server; the client's copy
    // missed it until this test.
    ["NotificationLinkType", ServerLinkType, client.NotificationLinkType],
  ])("%s", (_, serverEnum, clientEnum) => {
    expect(clientEnum).toEqual(serverEnum);
  });
});
