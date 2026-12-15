import LockClockRounded from "@mui/icons-material/LockClockRounded";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import { accountsContent as t } from "@/resources/accounts";

export default function HoldAmount({ cents, hidden }: { cents: number; hidden?: boolean }) {
  return (
    <Stack direction="row" spacing={1} data-testid="hold" sx={{ alignItems: "center", color: "warning.main" }}>
      <LockClockRounded aria-hidden="true" fontSize="small" />
      <Typography variant="body2" component="div" sx={{ fontWeight: 600 }}>
        <Amount cents={cents} hidden={hidden} /> {t.onHold}
      </Typography>
    </Stack>
  );
}
