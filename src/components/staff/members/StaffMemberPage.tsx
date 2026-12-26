"use client";

import AddCircleOutlineRounded from "@mui/icons-material/AddCircleOutlineRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import LockOpenRounded from "@mui/icons-material/LockOpenRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import HoldAmount from "@/components/accounts/HoldAmount";
import CardStatusChip from "@/components/cards/CardStatusChip";
import DetailList from "@/components/membership/DetailList";
import { staffIdentityRows } from "@/components/membership/identity-rows";
import DepositStatusChip from "@/components/check-deposits/DepositStatusChip";
import { scheduleTitle } from "@/components/schedules/ScheduleRows";
import { ScheduleStatusChip } from "@/components/schedules/ScheduleStatusChip";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import MemberStatusChip from "@/components/staff/members/MemberStatusChip";
import StaffActionDialog from "@/components/staff/members/StaffActionDialog";
import StaffHoldList from "@/components/staff/members/StaffHoldList";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { Rows, Section } from "@/components/staff/members/StaffSection";
import { DONE_PARAM, HOLD_PLACED, MEMBER_DELETED, STAFF_MEMBER_API } from "@/components/staff/members/api";
import { accountWords } from "@/components/staff/members/staff-member-helpers";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { accountNames, statusNames } from "@/resources/accounts";
import { rejectReasonNames } from "@/resources/check-deposits";
import { scheduleContent, schedulesContent } from "@/resources/schedules";
import {
  deleteReasonNames,
  lockReasonNames,
  memberStatusNames,
  releaseReasonNames,
  revokeReasonNames,
  staffMemberContent as t,
  unlockReasonNames,
} from "@/resources/staff-members";
import { StaffProfile, StaffTools } from "@/types/security";
import { StaffAccount, StaffHold, StaffMember, StaffMemberIdProps } from "@/types/staff";
import { formatDate, formatEventTime, formatLongDate } from "@/utils/date";
import { AccountStatus, AccountType, CashDirection, HoldKind, MemberStatus } from "@/utils/enum";
import { addressLines } from "@/utils/membership";
import { payeeName } from "@/utils/external-transfers";
import { formatCents } from "@/utils/money";

const HOLDABLE = [AccountType.Checking, AccountType.Savings];

type Action = { kind: "release"; hold: StaffHold; account: StaffAccount } | { kind: "lock" | "unlock" | "revoke" | "delete" };

// The read-only view of one member (D68; design.md §7, Phase 6A). The only
// controls are holds, lock and unlock, sign-out everywhere and delete, each
// for the roles that have them, each asking first.
export default function StaffMemberPage({ memberId }: StaffMemberIdProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { error, errorStatus, sendHttpRequest } = useHttp();
  const { sendHttpRequest: askProfile } = useHttp();
  const [view, setView] = useState<StaffMember | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [tools, setTools] = useState<StaffTools | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [nothingChanged, setNothingChanged] = useState<string | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: STAFF_MEMBER_API.DETAIL(memberId), method: "GET" },
        successRes: (res) => setView(res.data.data as StaffMember),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [memberId, sendHttpRequest],
  );

  useEffect(() => {
    load();
    askProfile({
      requestConfig: { url: STAFF_API.ME, method: "GET" },
      successRes: (res) => setTools((res.data.data as StaffProfile).tools),
      errorRes: () => false,
      noAnswer: () => false,
    });
  }, [askProfile, load]);

  // Back from the place-hold page: said once; closing drops the mark.
  const justPlaced = params.get(DONE_PARAM) === HOLD_PLACED;
  const snackbar = done ?? (justPlaced ? t.placed : null);
  const closeSnackbar = () => {
    setDone(null);
    if (justPlaced) router.replace(pathname, { scroll: false });
  };

  if (isMissing) return <StaffNotFound />;

  const finished = (message: string, changed: boolean) => {
    // Nothing is left to show here.
    if (action?.kind === "delete") return router.replace(`${ROUTES.STAFF_MEMBERS}?${DONE_PARAM}=${MEMBER_DELETED}`);
    setAction(null);
    if (justPlaced) router.replace(pathname, { scroll: false });
    if (changed) {
      setNothingChanged(null);
      setDone(message);
    } else setNothingChanged(message);
    load();
  };

  const member = view?.member;
  const name = member ? `${member.firstName} ${member.lastName}` : "";
  const holds = view ? view.accounts.flatMap((account) => account.holds.filter((hold) => hold.status === "active").map((hold) => ({ hold, account }))) : [];
  const dialog = (() => {
    if (!action || !view) return null;
    if (action.kind === "release") {
      const { hold, account } = action;
      const isCheck = hold.kind === HoldKind.CheckDeposit;
      return {
        title: t.releaseTitle,
        body: isCheck && hold.collectsOn ? t.releaseEarlyBody(formatCents(hold.amountCents), formatLongDate(hold.collectsOn)) : t.releaseBody(formatCents(hold.amountCents), accountWords(account)),
        confirm: t.releaseConfirm,
        reasons: releaseReasonNames,
        url: STAFF_MEMBER_API.RELEASE(memberId, hold.id!),
      };
    }
    if (action.kind === "lock") return { title: t.lockTitle, body: t.lockBody(name), confirm: t.lockConfirm, reasons: lockReasonNames, url: STAFF_MEMBER_API.LOCK(memberId) };
    if (action.kind === "unlock") return { title: t.unlockTitle, body: t.unlockBody(name), confirm: t.unlockConfirm, reasons: unlockReasonNames, url: STAFF_MEMBER_API.UNLOCK(memberId) };
    if (action.kind === "delete") return { title: t.deleteTitle, body: t.deleteBody(name), confirm: t.deleteConfirm, reasons: deleteReasonNames, url: STAFF_MEMBER_API.DELETE(memberId)};
    return { title: t.revokeTitle, body: t.revokeBody(name), confirm: t.revokeConfirm, reasons: revokeReasonNames, url: STAFF_MEMBER_API.REVOKE_SESSIONS(memberId) };
  })();

  const isLocked = member?.status === MemberStatus.Locked;
  const canLock = Boolean(tools?.lock) && (member?.status === MemberStatus.Active || isLocked);
  const canRevoke = Boolean(tools?.revokeSessions);
  const canDelete = Boolean(tools?.deleteMember) && Boolean(member);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBERS} label={t.back} />}
          {error && !view && <StaffLoadError message={error} status={errorStatus} onRetry={load} />}
          {!view && !error && (
            <Stack spacing={2} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 320 }} />
              <Skeleton variant="rounded" height={240} />
            </Stack>
          )}
          {view && member && (
            <>
              <Stack spacing={2}>
                <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                  <Typography variant="h1" data-testid="member-name" sx={{ overflowWrap: "anywhere", minWidth: 0 }}>
                    {name}
                  </Typography>
                  <MemberStatusChip status={member.status} />
                </Stack>
                <Typography color="textSecondary" data-testid="member-summary">
                  {t.memberNumber} <Box component="span" className="tabular" sx={{ fontWeight: 600, color: "text.primary" }}>{member.memberNumber}</Box> · {t.joined} {formatDate(member.joinedOn)}
                </Typography>
                {(canLock || canRevoke || canDelete) && (
                  <Stack direction="row" useFlexGap aria-label={t.actions} role="group" sx={{ flexWrap: "wrap", gap: 1 }}>
                    {canLock && !isLocked && (
                      <Button variant="outlined" color="error" startIcon={<LockRounded />} onClick={() => setAction({ kind: "lock" })} data-testid="member-lock">
                        {t.lock}
                      </Button>
                    )}
                    {canLock && isLocked && (
                      <Button variant="outlined" startIcon={<LockOpenRounded />} onClick={() => setAction({ kind: "unlock" })} data-testid="member-unlock">
                        {t.unlock}
                      </Button>
                    )}
                    {canRevoke && (
                      <Button variant="outlined" startIcon={<LogoutRounded />} onClick={() => setAction({ kind: "revoke" })} data-testid="member-revoke">
                        {t.revoke}
                      </Button>
                    )}
                    {canDelete && (
                      <Button variant="outlined" color="error" startIcon={<DeleteOutlineRounded />} onClick={() => setAction({ kind: "delete" })} data-testid="member-delete">
                        {t.delete}
                      </Button>
                    )}
                  </Stack>
                )}
                {nothingChanged && (
                  <Alert severity="info" role="status" data-testid="member-nothing-changed" onClose={() => setNothingChanged(null)}>
                    {nothingChanged}
                  </Alert>
                )}
                {error && <StaffLoadError message={error} status={errorStatus} onRetry={load} />}
              </Stack>

              <Box sx={{ display: "grid", gap: 3, alignItems: "start", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" } }}>
                <Stack spacing={3} sx={{ minWidth: 0 }}>
                  <Section id="profile" title={t.profile}>
                    <DetailList
                      rows={[
                        { label: t.memberNumber, value: <span className="tabular">{member.memberNumber}</span> },
                        { label: t.email, value: member.email },
                        { label: t.phone, value: <span className="tabular">{member.phone}</span> },
                        { label: t.address, value: addressLines(member.address).map((line) => <Box component="span" key={line} sx={{ display: "block" }}>{line}</Box>), testId: "member-address" },
                        ...(staffIdentityRows(member) ?? [{ label: t.identity, value: t.identityMissing }]),
                        { label: t.joined, value: formatDate(member.joinedOn) },
                        { label: t.status, value: memberStatusNames[member.status], testId: "member-status-words" },
                        { label: t.twoStep, value: member.twoStepOn ? t.on : t.off },
                        { label: t.sessions, value: member.activeSessions, testId: "member-sessions" },
                        ...(member.lock ? [{ label: t.locked, value: t.lockedLine(formatEventTime(member.lock.at), lockReasonNames[member.lock.reason], member.lock.by), testId: "member-lock-line" }] : []),
                        ...(member.lock?.note ? [{ label: t.staffNote, value: member.lock.note }] : []),
                      ]}
                    />
                  </Section>

                  <Section id="cards" title={t.cards}>
                    {view.cards.length === 0 ? (
                      <Typography color="textSecondary">{t.noCards}</Typography>
                    ) : (
                      <Rows label={t.cards} testId="member-card-list">
                        {view.cards.map((card) => (
                          <Box component="li" key={card.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                            <Typography className="tabular" sx={{ whiteSpace: "normal" }}>{t.cardLine(card.last4, card.expMonth, card.expYear)}</Typography>
                            <CardStatusChip status={card.status} />
                          </Box>
                        ))}
                      </Rows>
                    )}
                  </Section>

                  <Section id="payees" title={t.payees}>
                    {view.payees.length === 0 ? (
                      <Typography color="textSecondary">{t.noPayees}</Typography>
                    ) : (
                      <Rows label={t.payees} testId="member-payee-list">
                        {view.payees.map((payee) => (
                          <li key={payee.id}>
                            <Typography>{payeeName(payee)}</Typography>
                          </li>
                        ))}
                      </Rows>
                    )}
                  </Section>
                </Stack>

                <Stack spacing={3} sx={{ minWidth: 0 }}>
                  <Section id="accounts" title={t.accounts}>
                    {view.accounts.length === 0 ? (
                      <Typography color="textSecondary">{t.noAccounts}</Typography>
                    ) : (
                      <Rows label={t.accounts} testId="member-account-list">
                        {view.accounts.map((account) => (
                          <Box component="li" key={account.id} data-testid="member-account" data-account={account.id}>
                            <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1 }}>
                              <Typography component="h3" sx={{ fontWeight: 600 }}>
                                {accountNames[account.type]} <span className="tabular">{account.maskedNumber}</span>
                              </Typography>
                              {account.status !== AccountStatus.Open && <Chip size="small" label={statusNames[account.status]} />}
                            </Stack>
                            <Typography variant="body2" color="textSecondary">{t.available}</Typography>
                            <Typography component="div" data-testid="staff-available" sx={{ fontSize: "clamp(1.25rem, 6vw, 1.75rem)", fontWeight: 600, lineHeight: 1.25 }}>
                              <Amount cents={account.availableCents} />
                            </Typography>
                            <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5 }}>
                              {t.current}: <Box component="span" data-testid="staff-current" sx={{ fontWeight: 600, color: "text.primary" }}><Amount cents={account.balanceCents} /></Box>
                            </Typography>
                            {account.holdsCents > 0 && (
                              <Box sx={{ mt: 0.5 }}>
                                <HoldAmount cents={account.holdsCents} />
                              </Box>
                            )}
                            <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, mt: 1.5 }}>
                              {tools?.holds && account.status === AccountStatus.Open && HOLDABLE.includes(account.type) && (
                                <Button variant="outlined" startIcon={<AddCircleOutlineRounded />} href={ROUTES.STAFF_PLACE_HOLD(memberId, account.id)} data-testid="member-place-hold">
                                  {t.placeHold}
                                </Button>
                              )}
                              <Button variant="text" startIcon={<HistoryRounded />} href={ROUTES.STAFF_MEMBER_ACCOUNT(memberId, account.id)} data-testid="member-history">
                                {t.history}
                              </Button>
                            </Stack>
                          </Box>
                        ))}
                      </Rows>
                    )}
                    {/* Phase 7C (design.md §16): cash at the counter, for roles with CashPost. */}
                    {tools?.cash && view.accounts.some((account) => HOLDABLE.includes(account.type) && account.status === AccountStatus.Open) && (
                      <Stack direction="row" role="group" aria-label={t.cashLabel} useFlexGap sx={{ flexWrap: "wrap", gap: 1, mt: 2 }}>
                        <Button variant="outlined" href={ROUTES.STAFF_CASH_NEW(memberId, CashDirection.Deposit)} data-testid="member-cash-deposit">
                          {t.depositCash}
                        </Button>
                        <Button variant="outlined" href={ROUTES.STAFF_CASH_NEW(memberId, CashDirection.Withdrawal)} data-testid="member-cash-withdraw">
                          {t.withdrawCash}
                        </Button>
                      </Stack>
                    )}
                    {/* Owner, 2026-12-25: past activity, for Managers. */}
                    {tools?.pastActivity && view.accounts.some((account) => HOLDABLE.includes(account.type) && account.status === AccountStatus.Open) && (
                      <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, mt: 2 }}>
                        <Button variant="outlined" startIcon={<HistoryRounded />} href={ROUTES.STAFF_PAST_ACTIVITY(memberId)} data-testid="member-past-activity">
                          {t.pastActivity}
                        </Button>
                      </Stack>
                    )}
                  </Section>

                  <Section id="holds" title={t.holds}>
                    <StaffHoldList holds={holds} onRelease={tools?.holds ? (hold, account) => setAction({ kind: "release", hold, account }) : undefined} />
                  </Section>

                  <Section id="deposits" title={t.checkDeposits}>
                    {view.checkDeposits.length === 0 ? (
                      <Typography color="textSecondary">{t.noCheckDeposits}</Typography>
                    ) : (
                      <Rows label={t.checkDeposits} testId="member-deposit-list">
                        {view.checkDeposits.map((deposit) => (
                          <Box component="li" key={deposit.id}>
                            <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                              <Typography sx={{ fontWeight: 600 }}>
                                <Amount cents={deposit.amountCents} />
                              </Typography>
                              <DepositStatusChip status={deposit.status} />
                            </Stack>
                            <Typography variant="body2" color="textSecondary">
                              {accountNames[deposit.account.type]} <span className="tabular">{deposit.account.maskedNumber}</span> · {t.submitted(formatEventTime(deposit.submittedAt))}
                            </Typography>
                            {deposit.rejectReason && <Typography variant="body2">{rejectReasonNames[deposit.rejectReason]}</Typography>}
                          </Box>
                        ))}
                      </Rows>
                    )}
                  </Section>

                  <Section id="schedules" title={t.schedules}>
                    {view.schedules.length === 0 ? (
                      <Typography color="textSecondary">{t.noSchedules}</Typography>
                    ) : (
                      <Rows label={t.schedules} testId="member-schedule-list">
                        {view.schedules.map((schedule) => (
                          <Box component="li" key={schedule.id}>
                            <Stack direction="row" useFlexGap sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
                              <Typography sx={{ fontWeight: 500, minWidth: 0 }}>{scheduleTitle(schedule)}</Typography>
                              <ScheduleStatusChip status={schedule.status} />
                            </Stack>
                            <Typography variant="body2" color="textSecondary">
                              <Amount cents={schedule.amountCents} /> · {schedulesContent.kindNames[schedule.kind]} · {scheduleContent.words(schedule)}
                            </Typography>
                            {schedule.nextDate && <Typography variant="body2">{scheduleContent.next(schedule.nextDate)}</Typography>}
                          </Box>
                        ))}
                      </Rows>
                    )}
                  </Section>
                </Stack>
              </Box>
            </>
          )}
        </Stack>
      </Container>
      {dialog && (
        <StaffActionDialog
          isOpen={Boolean(action)}
          title={dialog.title}
          body={dialog.body}
          confirm={dialog.confirm}
          reasons={dialog.reasons}
          noteLabel={t.note}
          withNote={action?.kind !== "delete"}
          url={dialog.url}
          onDone={finished}
          onClose={() => setAction(null)}
        />
      )}
      {/* Above the footer line, which stays over every layer (design.md §9). */}
      <Snackbar open={Boolean(snackbar)} autoHideDuration={6000} onClose={closeSnackbar} message={snackbar} data-testid="member-done" sx={{ bottom: { xs: 56, sm: 64 } }} />
    </Box>
  );
}
