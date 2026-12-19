import DownloadRounded from "@mui/icons-material/DownloadRounded";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import { sampleCheckHref } from "@/constants/check-deposit";
import { depositContent as t } from "@/resources/check-deposits";
import { CheckImageSide } from "@/utils/enum";

const SIDES = [CheckImageSide.Front, CheckImageSide.Back];

// The sample check's front and back (D63). Plain download links, as
// ExportLink: the theme's Next.js Link would prefetch the address in the
// production build, and the server refuses its added query.
export default function SampleCheckDownloads({ amountCents }: { amountCents: number | null }) {
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      {SIDES.map((side) =>
        amountCents === null ? (
          <Button key={side} variant="outlined" startIcon={<DownloadRounded />} disabled data-testid={`sample-${side}`}>
            {side === CheckImageSide.Front ? t.sampleFront : t.sampleBack}
          </Button>
        ) : (
          <Button key={side} component="a" variant="outlined" startIcon={<DownloadRounded />} href={sampleCheckHref(side, amountCents)} download="" data-testid={`sample-${side}`}>
            {side === CheckImageSide.Front ? t.sampleFront : t.sampleBack}
          </Button>
        ),
      )}
    </Stack>
  );
}
