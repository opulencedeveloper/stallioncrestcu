"use client";

import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import ZoomInRounded from "@mui/icons-material/ZoomInRounded";
import ZoomOutRounded from "@mui/icons-material/ZoomOutRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import NoteField from "@/components/shared/NoteField";
import DepositStatusChip from "@/components/check-deposits/DepositStatusChip";
import { STAFF_CHECK_API, staffCheckImageHref } from "@/components/staff/check-deposits/api";
import { otherDeposits } from "@/components/staff/check-deposits/duplicates";
import Amount from "@/components/shared/Amount";
import StaffLoadError from "@/components/staff/StaffLoadError";
import TransferSummary from "@/components/transfers/TransferSummary";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { rejectReasonNames, staffDepositContent as t } from "@/resources/check-deposits";
import { StaffCheckDetails } from "@/types/check-deposit";
import { formatDate, formatEventTime } from "@/utils/date";
import { CheckDepositStatus, CheckImageSide, CheckRejectReason } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";

const ZOOMS = [1, 1.5, 2, 3];
const DECIDED = [CheckDepositStatus.Approved, CheckDepositStatus.Rejected];

// One photo, with Zoom in and Zoom out inside a region that scrolls and
// takes the keyboard focus.
function CheckPhoto({ id, side, label }: { id: string; side: CheckImageSide; label: string }) {
  const [zoom, setZoom] = useState(0);
  return (
    <Stack spacing={1} sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Typography component="h3" sx={{ fontWeight: 600, mr: "auto" }}>{label}</Typography>
        <Button size="small" startIcon={<ZoomOutRounded />} onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label={`${t.zoomOut}: ${label}`}>{t.zoomOut}</Button>
        <Button size="small" startIcon={<ZoomInRounded />} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label={`${t.zoomIn}: ${label}`}>{t.zoomIn}</Button>
      </Stack>
      <Box role="region" tabIndex={0} aria-label={t.imageRegion(label)} data-testid={`staff-image-${side}`} sx={{ overflow: "auto", maxHeight: 420, border: 1, borderColor: "outlineVariant", borderRadius: 1, "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}>
        <Box component="img" src={staffCheckImageHref(id, side)} alt={label} sx={{ display: "block", width: `${ZOOMS[zoom] * 100}%`, maxWidth: "none", height: "auto" }} />
      </Box>
    </Stack>
  );
}

// Review one check deposit (D66): claimed on opening, approved with the
// amount typed from the check, or rejected with a reason.
export default function StaffCheckDepositPage({ depositId }: { depositId: string }) {
  const loading = useHttp();
  const { sendHttpRequest: ask } = loading;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [deposit, setDeposit] = useState<StaffCheckDetails | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [reason, setReason] = useState<CheckRejectReason | "">("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const isBusy = useRef(false);

  const read = useCallback(
    () =>
      ask({
        requestConfig: { url: STAFF_CHECK_API.DETAIL(depositId), method: "GET" },
        successRes: (res) => setDeposit((res.data.data as { deposit: StaffCheckDetails }).deposit),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [ask, depositId],
  );

  // Opening claims it, unless someone else has it or it is decided: then it
  // is read only. It is read first, so a deposit that can't be claimed is
  // not asked for (no needless 409); if someone claims it in between, the
  // refusal reads it again.
  useEffect(() => {
    const claim = () =>
      ask({
        requestConfig: { url: STAFF_CHECK_API.CLAIM(depositId), method: "POST" },
        successRes: (res) => setDeposit((res.data.data as { deposit: StaffCheckDetails }).deposit),
        errorRes: ({ status }) => {
          if (status === 404) setIsMissing(true);
          else read();
          return false;
        },
        noAnswer: () => {
          read();
          return false;
        },
      });
    ask({
      requestConfig: { url: STAFF_CHECK_API.DETAIL(depositId), method: "GET" },
      successRes: (res) => {
        const found = (res.data.data as { deposit: StaffCheckDetails }).deposit;
        setDeposit(found);
        if (!DECIDED.includes(found.status) && (!found.claim || found.claim.isMine)) claim();
      },
      errorRes: ({ status }) => {
        if (status !== 404) return;
        setIsMissing(true);
        return false;
      },
    });
  }, [ask, depositId, read]);

  const once = async (task: () => Promise<void>) => {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      await task();
    } finally {
      isBusy.current = false;
    }
  };

  const decided = (next: StaffCheckDetails) => {
    setDeposit(next);
    setMessage(null);
  };

  const approve = (event: FormEvent) => {
    event.preventDefault();
    return once(async () => {
      setError(null);
      const cents = parseDollarsToCents(amount);
      if (cents === null) {
        setAmountError(t.amountError);
        document.getElementById("staff-amount")?.focus();
        return;
      }
      setAmountError(null);
      await sendHttpRequest({
        requestConfig: { url: STAFF_CHECK_API.APPROVE(depositId), method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body: { amountCents: cents } },
        successRes: (res) => decided((res.data.data as { deposit: StaffCheckDetails }).deposit),
        noAnswer: () => {
          setMessage(t.approveUnknown);
          return false;
        },
        errorRes: ({ status, data }) => {
          if (status >= 500) {
            setMessage(t.approveUnknown);
            return false;
          }
          key.current = crypto.randomUUID();
          if ((data.data as { field?: string } | null)?.field === "amountCents") {
            setAmountError(data.description);
            document.getElementById("staff-amount")?.focus();
            return false;
          }
          read();
        },
      });
    });
  };

  const reject = (event: FormEvent) => {
    event.preventDefault();
    return once(async () => {
      setError(null);
      if (!reason) {
        setReasonError(t.chooseReason);
        document.getElementById("staff-reason")?.focus();
        return;
      }
      setReasonError(null);
      await sendHttpRequest({
        requestConfig: { url: STAFF_CHECK_API.REJECT(depositId), method: "POST", body: { reason, note } },
        successRes: (res) => decided((res.data.data as { deposit: StaffCheckDetails }).deposit),
        errorRes: () => {
          read();
        },
      });
    });
  };

  const isDecided = deposit ? DECIDED.includes(deposit.status) : false;
  const claimedByOther = deposit?.claim && !deposit.claim.isMine;

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {loading.errorStatus !== 403 && (
            <Link href={ROUTES.STAFF_CHECK_DEPOSITS} sx={{ display: "inline-flex", alignItems: "center", alignSelf: "flex-start", gap: 1, minHeight: 48 }}>
              <ArrowBackRounded aria-hidden="true" fontSize="small" />
              {t.back}
            </Link>
          )}
          {isMissing && <Alert severity="info" role="status">{t.claimFailed}</Alert>}
          {loading.error && !deposit && <StaffLoadError message={loading.error} status={loading.errorStatus} onRetry={read} />}
          {!deposit && !isMissing && !loading.error && <Skeleton variant="rounded" height={420} role="status" aria-label={t.loading} />}
          {deposit && (
            <>
              <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Typography variant="h1">{t.oneTitle(formatCents(deposit.amountCents))}</Typography>
                <DepositStatusChip status={deposit.status} />
              </Stack>
              {claimedByOther && !isDecided && (
                <Alert severity="info" role="status" data-testid="staff-read-only">
                  {t.inReviewBy(deposit.claim!.staffName, formatEventTime(deposit.claim!.since))}. {t.readOnly}
                </Alert>
              )}
              {deposit.duplicates.length > 0 && (
                <Alert severity="warning" data-testid="staff-duplicate">
                  {t.duplicateWarning}{" "}
                  {otherDeposits(deposit.duplicates).map((other) => (
                    <Link key={other.id} href={ROUTES.STAFF_CHECK_DEPOSIT(other.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, mr: 2 }}>
                      {t.duplicateLink(other.sameMember)}
                    </Link>
                  ))}
                </Alert>
              )}
              {message && <Alert severity="warning" role="alert">{message}</Alert>}
              {error && <Alert severity="error" role="alert" data-testid="staff-error">{error}</Alert>}

              <Card component="section" aria-labelledby="staff-images-title">
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Typography id="staff-images-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 2 }}>{t.front} / {t.back2}</Typography>
                  {deposit.imagesDeleted || (!deposit.images.front && !deposit.images.back) ? (
                    <Typography>{t.imagesDeleted}</Typography>
                  ) : (
                    <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                      {deposit.images.front && <CheckPhoto id={deposit.id} side={CheckImageSide.Front} label={t.front} />}
                      {deposit.images.back && <CheckPhoto id={deposit.id} side={CheckImageSide.Back} label={t.back2} />}
                    </Stack>
                  )}
                </CardContent>
              </Card>

              <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ alignItems: "flex-start" }}>
                <Stack spacing={2} sx={{ flex: 1, minWidth: 0, width: "100%" }}>
                  <TransferSummary
                    rows={[
                      [t.member, deposit.memberName],
                      [t.memberNumber, <span key="number" className="tabular">{deposit.memberNumber}</span>],
                      [t.account, `${accountNames[deposit.account.type]} ${deposit.account.maskedNumber}`],
                      [t.amount, <Amount key="amount" cents={deposit.amountCents} />],
                      [t.submittedLabel, formatEventTime(deposit.submittedAt)],
                      [t.reviewedAmount, deposit.reviewedAmountCents !== null && <Amount key="reviewed" cents={deposit.reviewedAmountCents} />],
                      [t.reasonLabel, deposit.rejectReason && rejectReasonNames[deposit.rejectReason]],
                      [t.staffNote, deposit.staffNote],
                      [t.decided, deposit.decidedAt && `${deposit.decidedBy ? `${deposit.decidedBy}, ` : ""}${formatEventTime(deposit.decidedAt)}`],
                      [t.bankingDay, deposit.bankingDay && formatDate(deposit.bankingDay)],
                      [t.firstRelease, deposit.firstReleaseOn && formatDate(deposit.firstReleaseOn)],
                      [t.secondRelease, deposit.secondReleaseOn && formatDate(deposit.secondReleaseOn)],
                      [t.collected, deposit.collectedAt && formatEventTime(deposit.collectedAt)],
                    ]}
                  />
                  <Card component="section" aria-labelledby="staff-recent-title">
                    <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                      <Typography id="staff-recent-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>{t.recent}</Typography>
                      {deposit.recent.length === 0 ? (
                        <Typography color="textSecondary">{t.noRecent}</Typography>
                      ) : (
                        <Box component="ul" data-testid="staff-recent" sx={{ m: 0, pl: 3 }}>
                          {deposit.recent.map((each) => (
                            <li key={each.id}>
                              <Typography>
                                <Amount cents={each.amountCents} /> · {formatEventTime(each.submittedAt)} · <DepositStatusChip status={each.status} />
                                {each.rejectReason && ` ${rejectReasonNames[each.rejectReason]}`}
                              </Typography>
                            </li>
                          ))}
                        </Box>
                      )}
                    </CardContent>
                  </Card>
                </Stack>

                {deposit.canDecide && !isDecided && (
                  <Stack spacing={3} sx={{ flex: 1, minWidth: 0, width: "100%" }}>
                    <Card component="section" aria-labelledby="staff-approve-title">
                      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                        <Box component="form" method="post" noValidate onSubmit={approve} aria-labelledby="staff-approve-title">
                          <Stack spacing={2}>
                            <Typography id="staff-approve-title" variant="h2" sx={{ fontSize: "1.25rem" }}>{t.approve}</Typography>
                            <TextField
                              id="staff-amount"
                              label={t.checkAmount}
                              value={amount}
                              onChange={(event) => setAmount(event.target.value)}
                              error={Boolean(amountError)}
                              helperText={amountError}
                              required
                              slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
                            />
                            <Button type="submit" variant="contained" color="success" disabled={isLoading} data-testid="staff-approve">
                              {isLoading ? t.approving : t.approve}
                            </Button>
                          </Stack>
                        </Box>
                      </CardContent>
                    </Card>
                    <Card component="section" aria-labelledby="staff-reject-title">
                      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                        <Box component="form" method="post" noValidate onSubmit={reject} aria-labelledby="staff-reject-title">
                          <Stack spacing={2}>
                            <Typography id="staff-reject-title" variant="h2" sx={{ fontSize: "1.25rem" }}>{t.reject}</Typography>
                            <TextField
                              id="staff-reason"
                              label={t.reason}
                              value={reason}
                              onChange={(event) => setReason(event.target.value as CheckRejectReason)}
                              error={Boolean(reasonError)}
                              helperText={reasonError}
                              select
                              required
                              slotProps={{ inputLabel: { shrink: true }, select: { native: true } }}
                            >
                              <option value="" disabled>{t.reason}</option>
                              {Object.values(CheckRejectReason).map((each) => (
                                <option key={each} value={each}>{rejectReasonNames[each]}</option>
                              ))}
                            </TextField>
                            <NoteField id="staff-note" label={t.note} helperText={t.noteHelp} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} testId="staff-note" />
                            <Button type="submit" variant="outlined" color="error" disabled={isLoading} data-testid="staff-reject">
                              {isLoading ? t.rejecting : t.reject}
                            </Button>
                          </Stack>
                        </Box>
                      </CardContent>
                    </Card>
                  </Stack>
                )}
              </Stack>
            </>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
