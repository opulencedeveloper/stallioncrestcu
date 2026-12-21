"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import DetailList from "@/components/membership/DetailList";
import BackLink from "@/components/shared/BackLink";
import FocusedError from "@/components/shared/FocusedError";
import LoadError from "@/components/shared/LoadError";
import LinkAccountFields from "@/components/transfers/LinkAccountFields";
import { ROUTES } from "@/constants/routes";
import { LINK_FOR_TRANSFER, LINK_FOR_TRANSFER_PARAM, LINKED_ACCOUNT_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useFlowSteps, useHeadingFocus } from "@/hooks/useFlowSteps";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { linkedAccountsContent as t } from "@/resources/external-transfers";
import { LinkBank, LinkErrors, LinkValues } from "@/types/transfer";
import { FlowStep, MoveKind, TransferStep } from "@/utils/enum";
import { bankOf, linkErrors } from "@/utils/external-transfers";
import { fieldErrorsFrom } from "@/utils/form";
import { linkedAccountDigits } from "@/utils/linked-account-number";
import { hrefOf } from "@/utils/transfers";

const EMPTY: LinkValues = { routingNumber: "", type: "", accountNumber: "", accountNumberAgain: "", nickname: "" };

// An account at another bank by routing and account number (D100): the
// details, then a review with the last 4 only. What is typed stays in memory;
// which numbers are taken is in src/utils/linked-account-number.ts.
export default function LinkAccountPage() {
  const router = useRouter();
  const isForTransfer = useSearchParams().get(LINK_FOR_TRANSFER_PARAM) === LINK_FOR_TRANSFER;
  const back = isForTransfer ? hrefOf({ kind: MoveKind.External, step: TransferStep.Details }) : ROUTES.LINKED_ACCOUNTS;
  const { data, error: loadError, load } = useAccountData<{ banks: LinkBank[] }>(LINKED_ACCOUNT_API.BANKS);
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<LinkErrors>({});
  const [isReady, setIsReady] = useState(false);
  const { step, go, backToDetails, once } = useFlowSteps(isReady, false);
  const heading = useHeadingFocus(step, Object.keys(errors).length > 0);
  const form = useFocusFirstError(errors);
  const bank = data && bankOf(data.banks, values.routingNumber);
  const isReview = step === FlowStep.Review;

  const link = async () => {
    const nickname = values.nickname.trim();
    await once(() =>
      sendHttpRequest({
        requestConfig: {
          url: LINKED_ACCOUNT_API.LIST,
          method: "POST",
          body: { routingNumber: bank!.routingNumber, type: values.type, accountNumber: linkedAccountDigits(values.accountNumber), ...(nickname && { nickname }) },
        },
        // In place of the review, so Back doesn't return to it.
        successRes: () => router.replace(back),
        errorRes: (res) => {
          const refused = fieldErrorsFrom(res);
          if (!Object.keys(refused).length) return;
          backToDetails();
          setErrors(refused);
          return false;
        },
      }),
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isReview) return void link();
    const found = linkErrors(values, data!.banks);
    setErrors(found);
    if (Object.keys(found).length) return;
    setError(null);
    setIsReady(true);
    go(FlowStep.Review);
  };

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={back} label={isForTransfer ? t.backToTransfer : t.back} />
        <Typography ref={heading} variant="h1" tabIndex={-1}>{isReview ? t.reviewTitle : t.newTitle}</Typography>
        <Typography color="textSecondary">{isReview ? t.reviewIntro : t.newIntro}</Typography>
      </Stack>
      {loadError && <LoadError message={loadError} onRetry={load} />}
      {!data && !loadError && <RowsSkeleton label={t.banksLoading} />}
      {data && (
        <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} sx={{ maxWidth: 560 }}>
          {error && <FocusedError testId="link-error">{error}</FocusedError>}
          {!isReview && (
            <Stack spacing={3}>
              <LinkAccountFields banks={data.banks} values={values} errors={errors} onChange={(change) => setValues((current) => ({ ...current, ...change }))} />
              <Button type="submit" variant="contained" size="large">{t.review}</Button>
            </Stack>
          )}
          {isReview && bank && values.type && (
            <Stack spacing={3} data-testid="link-review">
              <DetailList
                rows={[
                  { label: t.bankRow, value: bank.name },
                  { label: t.type, value: t.types[values.type] },
                  { label: t.numberRow, value: `••••${linkedAccountDigits(values.accountNumber)!.slice(-4)}` },
                  ...(values.nickname.trim() ? [{ label: t.nickname, value: values.nickname.trim() }] : []),
                ]}
              />
              <Stack direction={{ xs: "column-reverse", sm: "row" }} spacing={1.5}>
                <Button variant="text" size="large" onClick={backToDetails} disabled={isLoading}>{t.change}</Button>
                <Button type="submit" variant="contained" size="large" disabled={isLoading}>{isLoading ? t.submitting : t.submit}</Button>
              </Stack>
            </Stack>
          )}
        </Box>
      )}
    </MemberPage>
  );
}
