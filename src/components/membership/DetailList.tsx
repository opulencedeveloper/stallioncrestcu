import Box from "@mui/material/Box";
import { DetailRow } from "@/types/member";

// Label over value on a narrow screen, beside it from 600 px.
export default function DetailList({ rows }: { rows: DetailRow[] }) {
  return (
    <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 2fr) minmax(0, 3fr)" }, columnGap: 2, "& dt": { color: "text.secondary" }, "& dd": { m: 0, mb: 1.5, fontWeight: 500, overflowWrap: "anywhere" } }}>
      {rows.map(({ label, value }) => (
        <Box key={label} sx={{ display: "contents" }}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </Box>
      ))}
    </Box>
  );
}
