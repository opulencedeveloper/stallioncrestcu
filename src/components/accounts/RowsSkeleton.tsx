import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";

// Rows that are still loading, about as high as real ones.
export default function RowsSkeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <Stack spacing={1} role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} variant="rounded" height={56} />
      ))}
    </Stack>
  );
}
