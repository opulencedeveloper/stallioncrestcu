import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { externalContent as t } from "@/resources/external-transfers";
import { ExternalDetails, ExternalKind } from "@/types/transfer";

// When the money leaves or arrives, in plain words, from dates the server
// worked out (D50).
export default function ExternalTiming({ direction, dates }: { direction: ExternalKind; dates: Pick<ExternalDetails, "delay" | "businessDate" | "settlesOn" | "availableOn"> }) {
  return (
    <Stack spacing={1} data-testid="external-timing">
      <Typography sx={{ fontWeight: 600 }}>{t.starts(dates.delay, dates.businessDate)}</Typography>
      <Typography color="textSecondary">{t.then(direction, dates)}</Typography>
    </Stack>
  );
}
