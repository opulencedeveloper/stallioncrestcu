"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useLayoutEffect, useRef } from "react";
import MemberPage from "@/components/dashboard/MemberPage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import ChooseTransfer from "@/components/transfers/ChooseTransfer";
import ScheduleDone from "@/components/transfers/ScheduleDone";
import TransferDetails from "@/components/transfers/TransferDetails";
import TransferDone from "@/components/transfers/TransferDone";
import TransferReview from "@/components/transfers/TransferReview";
import { ROUTES } from "@/constants/routes";
import { useMoveMoney } from "@/hooks/useMoveMoney";
import { moveMoneyContent as t } from "@/resources/transfers";
import { MoveKind, TransferStep } from "@/utils/enum";

// Choose, details, review, done (design.md §11).
export default function MoveMoneyPage() {
  const flow = useMoveMoney();
  const { kind, step, accounts, errors, error, request, done } = flow;
  const title = useRef<HTMLHeadingElement>(null);
  const at = `${kind}/${step}`;
  const shownAt = useRef(at);
  const isExternal = kind === MoveKind.External;
  const isPayment = kind === MoveKind.BillPay;
  const isReady = accounts && (!isExternal || flow.linkedAccounts) && (!isPayment || flow.payees);
  const loadError = flow.loadError ?? (isExternal ? flow.linkedError : isPayment ? flow.payeesError : null);
  const hasErrors = Object.keys(errors).length > 0;

  // Each new step starts at its heading; an error at its own field.
  // Before the step is drawn: a moment later it would take focus back from
  // someone already pressing Tab.
  useLayoutEffect(() => {
    if (shownAt.current === at) return;
    shownAt.current = at;
    if (!hasErrors) title.current?.focus();
  }, [at, hasErrors]);

  let text = !kind || step === TransferStep.Choose ? t.title : step === TransferStep.Details ? t.detailsTitle[kind] : t.doneTitle[kind];
  if (kind && step === TransferStep.Review) text = request?.repeat ? t.reviewScheduleTitle : isPayment ? t.reviewPaymentTitle : t.reviewTitle;
  if (kind && step === TransferStep.Done && done?.schedule) text = t.doneScheduleTitle;
  const heading = (
    <Typography id="move-money-title" ref={title} tabIndex={-1} variant="h1" sx={{ "&:focus": { outline: "none" } }}>
      {text}
    </Typography>
  );

  return (
    <MemberPage>
      <Stack spacing={2}>
        {kind && step === TransferStep.Details && <BackLink href={ROUTES.MOVE_MONEY} label={t.otherKind} />}
        {error && step !== TransferStep.Done && (
          <Alert severity="error" role="alert" data-testid="transfer-error">{error}</Alert>
        )}
        {request?.isUnknown && step === TransferStep.Details && (
          <Alert severity="warning" role="alert" data-testid="transfer-unknown">
            <AlertTitle>{t.unknownTitle}</AlertTitle>
            {t.unknownDetails}
          </Alert>
        )}

        {(!kind || step === TransferStep.Choose) && <ChooseTransfer heading={heading} onChoose={flow.choose} />}

        {kind && step === TransferStep.Details && (isReady ? (
          <TransferDetails
            heading={heading}
            kind={kind}
            accounts={accounts!}
            linkedAccounts={flow.linkedAccounts}
            payees={flow.payees}
            today={flow.today}
            balancesHidden={flow.balancesHidden}
            form={flow.form}
            errors={errors}
            isLoading={flow.isLoading}
            onChange={flow.change}
            onReview={() => flow.review(kind)}
          />
        ) : (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            {heading}
            {loadError ? (
              <LoadError message={loadError} onRetry={!accounts ? flow.load : isPayment ? flow.loadPayees : flow.loadLinked} />
            ) : (
              <Stack spacing={3} role="status" aria-label={t.loading} aria-busy="true">
                <Skeleton variant="rounded" height={56} />
                <Skeleton variant="rounded" height={56} />
                <Skeleton variant="rounded" height={56} />
              </Stack>
            )}
          </Stack>
        ))}

        {step === TransferStep.Review && request && (
          <TransferReview heading={heading} today={flow.today} request={request} isLoading={flow.isLoading} onSend={flow.send} onChangeDetails={flow.changeDetails} />
        )}
        {step === TransferStep.Done && done?.schedule && <ScheduleDone heading={heading} schedule={done.schedule} />}
        {step === TransferStep.Done && done?.transfer && (
          <TransferDone heading={heading} transfer={done.transfer} reviewedOverdraftCents={done.reviewedOverdraftCents} reviewedBusinessDate={done.reviewedBusinessDate} />
        )}
      </Stack>
    </MemberPage>
  );
}
