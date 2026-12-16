import Chip from "@mui/material/Chip";
import { transferStatusNames } from "@/resources/external-transfers";
import { TransferStatus } from "@/utils/enum";

const { Pending, Processing, Posted, Returned, Cancelled, Failed } = TransferStatus;
const COLORS = { [Pending]: "warning.main", [Processing]: "warning.main", [Posted]: "success.main", [Returned]: "error.main", [Failed]: "error.main", [Cancelled]: "text.secondary" };

// The word says it; the colour is an extra (design.md §11).
export default function StatusChip({ status }: { status: TransferStatus }) {
  return <Chip size="small" variant="outlined" label={transferStatusNames[status]} data-testid="transfer-status" sx={{ color: COLORS[status], borderColor: "currentColor", bgcolor: "background.paper", fontWeight: 600 }} />;
}
