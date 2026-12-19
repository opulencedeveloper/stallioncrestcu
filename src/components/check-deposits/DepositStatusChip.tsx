import Chip from "@mui/material/Chip";
import { depositContent as t, depositStatusColors } from "@/resources/check-deposits";
import { CheckDepositStatus } from "@/utils/enum";

// The word says it; the colour is an extra (design.md §11).
export default function DepositStatusChip({ status }: { status: CheckDepositStatus }) {
  return (
    <Chip
      size="small"
      variant="outlined"
      label={t.stepNames[status]}
      data-testid="deposit-status"
      sx={{ color: `${depositStatusColors[status]}.main`, borderColor: "currentColor", bgcolor: "background.paper", fontWeight: 600 }}
    />
  );
}
