"use client";

import ExpandLessRounded from "@mui/icons-material/ExpandLessRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useId, useState } from "react";
import DetailList from "@/components/membership/DetailList";
import { drawnCheckContent as t } from "@/resources/check-deposits";
import { DrawnCheck } from "@/types/check-deposit";
import { amountInWords } from "@/utils/check-words";
import { formatDate } from "@/utils/date";
import { formatCents } from "@/utils/money";

// Every value of the drawing as text: for screen readers, and for anyone to
// whom the drawing is too small.
export default function CheckText({ check }: { check: DrawnCheck }) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  return (
    <Box>
      <Button variant="text" onClick={() => setIsOpen((open) => !open)} aria-expanded={isOpen} aria-controls={id} endIcon={isOpen ? <ExpandLessRounded /> : <ExpandMoreRounded />}>
        {t.readAsText}
      </Button>
      <Box id={id} hidden={!isOpen} data-testid="check-text" sx={{ pt: 1 }}>
        <DetailList
          rows={[
            { label: t.payer, value: `${check.payer}, ${t.payerLine}` },
            { label: t.payee, value: check.payee },
            { label: t.amount, value: `${formatCents(check.amountCents)}, ${amountInWords(check.amountCents)}` },
            { label: t.number, value: check.number },
            { label: t.date, value: formatDate(check.writtenOn) },
            { label: t.bank, value: check.bankName },
            { label: t.routing, value: check.routingNumber },
            { label: t.account, value: check.accountNumber },
            { label: t.memoLabel, value: t.memoText },
            { label: t.back, value: `${check.payee}. ${t.endorsement}` },
            { label: t.backNumber, value: check.backNumber },
            { label: t.footerLabel, value: t.footer },
          ]}
        />
      </Box>
    </Box>
  );
}
