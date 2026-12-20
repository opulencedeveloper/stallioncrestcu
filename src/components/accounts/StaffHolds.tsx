import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { accountsContent as t, staffHoldReasonText } from "@/resources/accounts";
import { MemberStaffHold } from "@/types/account";
import { formatLongDate } from "@/utils/date";
import { formatCents } from "@/utils/money";

// The member's view of a staff hold (D69; design.md §7, Phase 6A): the
// amount, the reason in plain words and until when. Never the staff note or
// who placed it.
export default function StaffHolds({ holds }: { holds: MemberStaffHold[] }) {
  if (!holds.length) return null;
  return (
    <Box component="section" aria-labelledby="staff-holds-title" data-testid="staff-holds">
      <Typography id="staff-holds-title" variant="h3" sx={{ fontSize: "1rem", fontWeight: 600, mb: 0.5 }}>
        {t.holdsTitle}
      </Typography>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {holds.map((hold, index) => (
          <Box component="li" key={index} data-testid="staff-hold" sx={{ py: 1, borderTop: index ? 1 : 0, borderColor: "outlineVariant", overflowWrap: "anywhere" }}>
            <Typography sx={{ fontWeight: 600 }}>{t.staffHold(formatCents(hold.amountCents))}</Typography>
            <Typography variant="body2">{staffHoldReasonText[hold.reason]}</Typography>
            <Typography variant="body2" color="textSecondary">
              {hold.releaseOn ? t.holdUntil(formatLongDate(hold.releaseOn)) : t.holdUntilReleased}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
