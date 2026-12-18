import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { FormEvent, useState } from "react";
import { TRANSFER_FILTERS } from "@/constants/transfers";
import { transferFilterNames, transfersContent as t, transferStatusNames } from "@/resources/external-transfers";
import { keepParams } from "@/utils/transaction-filters";

const select = { select: true, slotProps: { inputLabel: { shrink: true }, select: { native: true } } };

// The filters in use are the page's address; this form only edits them. A
// new address makes a new form.
export default function TransferFilters({ query, onApply }: { query: string; onApply: (query: string) => void }) {
  const inUse = new URLSearchParams(query);
  const [form, setForm] = useState({ kind: inUse.get("kind") ?? "", status: inUse.get("status") ?? "" });
  const field = (name: keyof typeof form, label: string) => ({
    id: `transfers-${name}`,
    label,
    value: form[name],
    onChange: (event: { target: { value: string } }) => setForm((before) => ({ ...before, [name]: event.target.value })),
  });
  const options = (names: Record<string, string>) => Object.entries(names).map(([value, name]) => <option key={value} value={value}>{name}</option>);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onApply(keepParams(new URLSearchParams(form).toString(), TRANSFER_FILTERS));
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-label={t.filters} sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" } }}>
      <TextField {...field("kind", t.kind)} {...select}>
        <option value="">{t.anyKind}</option>
        {options(transferFilterNames)}
      </TextField>
      <TextField {...field("status", t.status)} {...select}>
        <option value="">{t.anyStatus}</option>
        {options(transferStatusNames)}
      </TextField>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", gridColumn: { sm: "1 / -1" } }}>
        <Button type="submit" variant="outlined">{t.apply}</Button>
        {query && <Button variant="text" onClick={() => onApply("")}>{t.clear}</Button>}
      </Stack>
    </Box>
  );
}
