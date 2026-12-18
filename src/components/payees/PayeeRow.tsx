import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { MAX_PAYEE_NICKNAME_LENGTH, PAYEE_API } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { billerCategoryNames, payeesContent as t } from "@/resources/payees";
import { PayeeRowProps } from "@/types/payee";

// One payee, with its nickname and a way to remove it. A removal that is
// refused says which payment or schedule uses it (D52).
export default function PayeeRow({ payee, onChanged }: PayeeRowProps) {
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [nickname, setNickname] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const name = `${payee.billerName} ${payee.maskedNumber}`;
  const url = PAYEE_API.DETAIL(payee.id);

  const rename = (event: FormEvent) => {
    event.preventDefault();
    sendHttpRequest({
      requestConfig: { url, method: "PUT", body: { nickname: nickname ?? "" } },
      successRes: () => {
        setNickname(null);
        onChanged(t.renamed);
      },
    });
  };
  const remove = () =>
    sendHttpRequest({
      requestConfig: { url, method: "DELETE" },
      successRes: () => {
        setIsRemoving(false);
        onChanged(t.removed);
      },
    });

  return (
    <Box component="li" data-testid="payee" data-payee={payee.id} sx={{ py: 2, borderTop: 1, borderColor: "outlineVariant", "&:first-of-type": { borderTop: 0, pt: 0 } }}>
      <Stack spacing={1}>
        <div>
          {payee.nickname && <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }} data-testid="payee-nickname">{payee.nickname}</Typography>}
          <Typography sx={{ fontWeight: payee.nickname ? 400 : 600, overflowWrap: "anywhere" }}>{payee.billerName}</Typography>
          <Typography variant="body2" color="textSecondary">
            {billerCategoryNames[payee.category]} · {t.account(payee.maskedNumber)}
          </Typography>
        </div>
        {nickname === null ? (
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
            <Button variant="outlined" onClick={() => { setError(null); setNickname(payee.nickname ?? ""); }} aria-label={`${payee.nickname ? t.editNickname : t.addNickname}: ${name}`}>
              {payee.nickname ? t.editNickname : t.addNickname}
            </Button>
            <Button variant="text" color="error" onClick={() => { setError(null); setIsRemoving(true); }} aria-label={`${t.remove}: ${name}`}>
              {t.remove}
            </Button>
          </Stack>
        ) : (
          <Box component="form" noValidate onSubmit={rename} aria-label={`${t.nickname}: ${name}`} sx={{ maxWidth: 480 }}>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                id={`nickname-${payee.id}`}
                label={t.nickname}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                autoFocus
                error={Boolean(error)}
                helperText={error ?? t.nicknameHint}
                slotProps={{ htmlInput: { maxLength: MAX_PAYEE_NICKNAME_LENGTH, autoComplete: "off" } }}
              />
              <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
                <Button type="submit" variant="contained" disabled={isLoading}>{t.save}</Button>
                <Button variant="text" onClick={() => setNickname(null)} disabled={isLoading}>{t.cancel}</Button>
              </Stack>
            </Stack>
          </Box>
        )}
      </Stack>
      <ConfirmDialog
        isOpen={isRemoving}
        title={t.removeTitle}
        body={t.removeBody(payee.nickname ?? name)}
        error={error}
        keep={t.keep}
        confirm={t.confirm}
        isLoading={isLoading}
        onClose={() => setIsRemoving(false)}
        onConfirm={remove}
      />
    </Box>
  );
}
