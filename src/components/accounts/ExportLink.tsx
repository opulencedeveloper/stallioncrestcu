"use client";

import DownloadRounded from "@mui/icons-material/DownloadRounded";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { MouseEvent } from "react";
import { ACCOUNT_API, exportHref } from "@/constants/account";
import { useHttp } from "@/hooks/useHttp";
import { transactionsContent as t } from "@/resources/accounts";
import { ExportLinkProps } from "@/types/account";

// A plain link to the API (CONVENTIONS.md §11). An ordinary click first
// asks for the account, as a link alone can't renew a session that has just
// expired.
export default function ExportLink({ accountId, query, matchCount, exportLimit }: ExportLinkProps) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const href = exportHref(accountId, query);

  const onClick = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (isLoading) return;
    sendHttpRequest({ requestConfig: { url: ACCOUNT_API.DETAIL(accountId), method: "GET" }, successRes: () => window.location.assign(href) });
  };

  if (matchCount > exportLimit) {
    return (
      <Typography variant="body2" color="textSecondary" data-testid="export-too-long">
        {t.exportTooLong(exportLimit)}
      </Typography>
    );
  }
  return (
    <Stack spacing={1} data-screen-only="">
      <Button component="a" href={href} onClick={onClick} variant="outlined" startIcon={<DownloadRounded />} sx={{ alignSelf: "flex-start" }}>
        {isLoading ? t.exportChecking : t.export}
      </Button>
      {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
    </Stack>
  );
}
