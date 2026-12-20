import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import { Rows } from "@/components/staff/members/StaffSection";
import { endsWithTransfer, holdKindWords, holdUntilWords } from "@/components/staff/members/staff-member-helpers";
import { accountNames } from "@/resources/accounts";
import { staffHoldReasonNames, staffMemberContent as t } from "@/resources/staff-members";
import { StaffAccount, StaffHold } from "@/types/staff";
import { formatEventTime } from "@/utils/date";
import { HoldKind } from "@/utils/enum";

// Every active hold, as staff see it (design.md §7, Phase 6A): amount, kind
// in words, until when; a staff hold's reason, note and who placed it.
// "Release" only on staff and check-deposit holds, for staff who may
// (onRelease given); "Ends with its transfer" on the others.
export default function StaffHoldList({ holds, onRelease }: { holds: { hold: StaffHold; account: StaffAccount }[]; onRelease?: (hold: StaffHold, account: StaffAccount) => void }) {
  if (!holds.length) return <Typography color="textSecondary" data-testid="member-no-holds">{t.noHolds}</Typography>;
  return (
    <Rows label={t.holds} testId="member-hold-list">
      {holds.map(({ hold, account }, index) => (
        <Box component="li" key={hold.id ?? `hold-${index}`} data-testid="member-hold" data-kind={hold.kind}>
          <Typography sx={{ fontWeight: 600 }}>
            <Amount cents={hold.amountCents} /> · {holdKindWords(hold)}
          </Typography>
          <Typography variant="body2">
            {accountNames[account.type]} <span className="tabular">{account.maskedNumber}</span> · {holdUntilWords(hold.releaseOn)}
          </Typography>
          {hold.kind === HoldKind.Staff && (
            <>
              {hold.staffReason && <Typography variant="body2" data-testid="member-hold-reason">{staffHoldReasonNames[hold.staffReason]}</Typography>}
              {hold.note && <Typography variant="body2" color="textSecondary" data-testid="member-hold-note">{t.staffNote}: {hold.note}</Typography>}
              {hold.placedBy && <Typography variant="body2" color="textSecondary">{t.placedBy(hold.placedBy, formatEventTime(hold.placedAt))}</Typography>}
            </>
          )}
          {onRelease && hold.releasable && hold.id && (
            <Button variant="outlined" onClick={() => onRelease(hold, account)} sx={{ mt: 1 }} data-testid="member-release">
              {t.release}
            </Button>
          )}
          {endsWithTransfer(hold) && <Typography variant="body2" color="textSecondary" data-testid="member-hold-transfer">{t.endsWithTransfer}</Typography>}
        </Box>
      ))}
    </Rows>
  );
}
