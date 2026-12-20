import LockRounded from "@mui/icons-material/LockRounded";
import Chip from "@mui/material/Chip";
import { memberStatusNames } from "@/resources/staff-members";
import { MemberStatus } from "@/utils/enum";

// A member's status in words, never by colour alone (design.md §7, Phase
// 6A): Active in success, Locked in error with a lock icon, the others in
// the plain outline colour.
export default function MemberStatusChip({ status }: { status: MemberStatus }) {
  const color = status === MemberStatus.Active ? "success" : status === MemberStatus.Locked ? "error" : "default";
  return (
    <Chip
      label={memberStatusNames[status]}
      color={color}
      variant="outlined"
      icon={status === MemberStatus.Locked ? <LockRounded aria-hidden="true" /> : undefined}
      data-testid="member-status"
      data-status={status}
      sx={{ transition: "none", maxWidth: "100%", fontWeight: 600, ...(color === "default" && { color: "text.secondary" }), "& .MuiChip-label": { whiteSpace: "normal" }, height: "auto", minHeight: 32 }}
    />
  );
}
