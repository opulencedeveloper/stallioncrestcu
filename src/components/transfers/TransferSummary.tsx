import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { ReactNode } from "react";

// What is, or was, moved: the same list on review and done.
export default function TransferSummary({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <Box component="dl" data-testid="transfer-summary" sx={{ m: 0, border: 1, borderColor: "outlineVariant", borderRadius: 1.5, px: { xs: 2, sm: 3 } }}>
      {rows.filter(([, value]) => value).map(([label, value], index) => (
        <Box key={label} sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 2, py: 1.5, borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}>
          <Typography component="dt" color="textSecondary">{label}</Typography>
          <Typography component="dd" sx={{ m: 0, fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>{value}</Typography>
        </Box>
      ))}
    </Box>
  );
}
