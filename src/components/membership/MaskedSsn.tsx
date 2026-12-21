import Box from "@mui/material/Box";
import { visuallyHidden } from "@mui/utils";
import { identityContent as t } from "@/resources/membership";
import { maskedSsn } from "@/utils/ssn";

// "•••-••-1234", read out as "Ending in 1234".
export default function MaskedSsn({ last4 }: { last4: string }) {
  return (
    <>
      <span aria-hidden="true" className="tabular" data-testid="masked-ssn">{maskedSsn(last4)}</span>
      <Box component="span" sx={visuallyHidden}>{t.ssnEnding(last4)}</Box>
    </>
  );
}
