import Box from "@mui/material/Box";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { colorTokens as c, publicTokens as p } from "@/theme/tokens";

interface RatesTableProps {
  caption: string;
  columns: readonly string[];
  rows: readonly {
    account: string;
    rate: string;
    apy: string;
    fee: string;
    term: string;
  }[];
}

const cardSx = {
  borderRadius: `${p.cardRadiusPx}px`,
  border: `1px solid ${c.outlineVariant}`,
  bgcolor: c.surface,
} as const;

// Rates at a glance (design.md §13.6): a table from md, stacked cards on
// phones, where every value wraps rather than clips (320 px included).
export default function RatesTable({
  caption,
  columns,
  rows,
}: RatesTableProps) {
  const rest = columns.slice(1);
  const values = (row: RatesTableProps["rows"][number]) => [
    row.rate,
    row.apy,
    row.fee,
    row.term,
  ];
  return (
    <>
      <Box
        sx={{
          ...cardSx,
          display: { xs: "none", md: "block" },
          overflow: "hidden",
        }}
      >
        <Table aria-label={caption}>
          <TableHead>
            <TableRow>
              {columns.map((column) => (
                <TableCell
                  key={column}
                  scope="col"
                  sx={{ fontWeight: 600, fontSize: "1rem", py: 2.5 }}
                >
                  {column}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.account}
                sx={{ "&:last-child td, &:last-child th": { borderBottom: 0 } }}
              >
                <TableCell
                  component="th"
                  scope="row"
                  sx={{ fontWeight: 600, fontSize: "1rem", py: 2.5 }}
                >
                  {row.account}
                </TableCell>
                {values(row).map((value, index) => (
                  <TableCell
                    key={rest[index]}
                    className="tabular"
                    sx={{ fontSize: "1rem", py: 2.5, whiteSpace: "normal" }}
                  >
                    {value}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      <Box
        component="ul"
        aria-label={caption}
        sx={{
          display: { xs: "grid", md: "none" },
          gap: 2,
          listStyle: "none",
          p: 0,
          m: 0,
        }}
      >
        {rows.map((row) => (
          <Box component="li" key={row.account} sx={{ ...cardSx, p: 3 }}>
            <Typography
              component="h3"
              sx={{ fontWeight: 600, fontSize: "1.25rem", mb: 1.5 }}
            >
              {row.account}
            </Typography>
            <Box component="dl" sx={{ m: 0, display: "grid", gap: 1.5 }}>
              {values(row).map((value, index) => (
                <Box key={rest[index]} sx={{ minWidth: 0 }}>
                  <Typography
                    component="dt"
                    variant="body2"
                    sx={{ color: c.onSurfaceVariant }}
                  >
                    {rest[index]}
                  </Typography>
                  <Typography
                    component="dd"
                    className="tabular"
                    sx={{
                      m: 0,
                      whiteSpace: "normal",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {value}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
        ))}
      </Box>
    </>
  );
}
