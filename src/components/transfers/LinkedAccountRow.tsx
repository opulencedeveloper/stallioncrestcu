import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { LINKED_ACCOUNT_API, MAX_NICKNAME_LENGTH } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { linkedAccountsContent as t } from "@/resources/external-transfers";
import { LinkedAccountRowProps } from "@/types/transfer";
import { linkedName } from "@/utils/external-transfers";

// One linked account, with its nickname and a way to remove it.
export default function LinkedAccountRow({ linked, onChanged }: LinkedAccountRowProps) {
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [nickname, setNickname] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const name = linkedName({ ...linked, nickname: null });
  const url = LINKED_ACCOUNT_API.DETAIL(linked.id);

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
    <Box component="li" data-testid="linked-account" sx={{ py: 2, borderTop: 1, borderColor: "outlineVariant", "&:first-of-type": { borderTop: 0, pt: 0 } }}>
      <Stack spacing={1}>
        <div>
          {linked.nickname && <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }} data-testid="linked-nickname">{linked.nickname}</Typography>}
          <Typography sx={{ fontWeight: linked.nickname ? 400 : 600, overflowWrap: "anywhere" }}>{name}</Typography>
        </div>
        {nickname === null ? (
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
            <Button variant="outlined" onClick={() => { setError(null); setNickname(linked.nickname ?? ""); }} aria-label={`${linked.nickname ? t.editNickname : t.addNickname}: ${name}`}>
              {linked.nickname ? t.editNickname : t.addNickname}
            </Button>
            <Button variant="text" color="error" onClick={() => { setError(null); setIsRemoving(true); }} aria-label={`${t.remove}: ${name}`}>
              {t.remove}
            </Button>
          </Stack>
        ) : (
          <Box component="form" noValidate onSubmit={rename} aria-label={`${t.nickname}: ${name}`} sx={{ maxWidth: 480 }}>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                id={`nickname-${linked.id}`}
                label={t.nickname}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                autoFocus
                error={Boolean(error)}
                helperText={error ?? t.nicknameHint}
                slotProps={{ htmlInput: { maxLength: MAX_NICKNAME_LENGTH, autoComplete: "off" } }}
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
        body={t.removeBody(name)}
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
