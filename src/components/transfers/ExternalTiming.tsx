import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { externalContent as t } from "@/resources/external-transfers";
import { internationalContent } from "@/resources/international";
import { billPayContent } from "@/resources/payees";
import { ExternalDetails, SteppedKind } from "@/types/transfer";
import { TransferKind } from "@/utils/enum";

// When the money leaves or arrives, in plain words, from dates the server
// worked out (D50, D53).
export default function ExternalTiming({ direction, dates }: { direction: SteppedKind; dates: Pick<ExternalDetails, "delay" | "businessDate" | "settlesOn" | "availableOn"> }) {
  return (
    <Stack spacing={1} data-testid="external-timing">
      <Typography sx={{ fontWeight: 600 }}>{t.starts(dates.delay, dates.businessDate)}</Typography>
      <Typography color="textSecondary">{direction === TransferKind.BillPay ? billPayContent.then(dates.settlesOn) : direction === TransferKind.International ? internationalContent.then(dates.settlesOn) : t.then(direction, dates)}</Typography>
    </Stack>
  );
}
