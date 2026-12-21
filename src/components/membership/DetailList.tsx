import Box from "@mui/material/Box";
import { DetailRow } from "@/types/member";

// Label over value where the list is narrow, beside it from 26 rem of its
// own width: so also for large text, and in a narrow card on a wide screen.
export default function DetailList({ rows }: { rows: DetailRow[] }) {
  return (
    <Box sx={{ containerType: "inline-size" }}>
      <Box
        component="dl"
        sx={{
          m: 0,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          columnGap: 2,
          "& dt": { color: "text.secondary" },
          "& dd": { m: 0, mb: 1.5, fontWeight: 500, overflowWrap: "anywhere" },
          "@container (min-width: 26rem)": { gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)", "& dt": { mb: 1.5 } },
        }}
      >
        {rows.map(({ label, value, testId }) => (
          <Box key={label} sx={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd data-testid={testId}>{value}</dd>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
