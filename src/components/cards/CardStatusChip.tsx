import AcUnitRounded from "@mui/icons-material/AcUnitRounded";
import BlockRounded from "@mui/icons-material/BlockRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import Chip from "@mui/material/Chip";
import { cardStatusNames } from "@/resources/cards";
import { CardStatus } from "@/utils/enum";

const ICONS = { [CardStatus.Active]: CheckCircleRounded, [CardStatus.Frozen]: AcUnitRounded, [CardStatus.Lost]: BlockRounded };
const COLORS = { [CardStatus.Active]: "success", [CardStatus.Frozen]: "secondary", [CardStatus.Lost]: "default" } as const;

// The status in words and an icon, never by color alone.
export default function CardStatusChip({ status }: { status: CardStatus }) {
  const Icon = ICONS[status];
  return <Chip icon={<Icon aria-hidden="true" />} label={cardStatusNames[status]} color={COLORS[status]} variant="outlined" data-testid="card-status" data-status={status} sx={{ transition: "none" }} />;
}
