"use client";

import FilterListRounded from "@mui/icons-material/FilterListRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { FormEvent, useState } from "react";
import { MAX_SEARCH_LENGTH } from "@/constants/account";
import { directionNames, transactionsContent as t, transactionTypeNames } from "@/resources/accounts";
import { TransactionFilterForm, TransactionFiltersProps } from "@/types/account";
import { TransactionDirection, TransactionType } from "@/utils/enum";
import { parseDollarsToCents } from "@/utils/money";
import { formToQuery, queryToForm } from "@/utils/transaction-filters";

type Errors = Partial<Record<keyof TransactionFilterForm, string>>;

function check(form: TransactionFilterForm): Errors {
  const errors: Errors = {};
  for (const key of ["min", "max"] as const) if (form[key].trim() && parseDollarsToCents(form[key]) === null) errors[key] = t.amountError;
  const [min, max] = [parseDollarsToCents(form.min), parseDollarsToCents(form.max)];
  if (!errors.max && min !== null && max !== null && min > max) errors.max = t.amountOrder;
  if (form.from && form.to && form.from > form.to) errors.to = t.dateOrder;
  return errors;
}

// The filters in use are the page's address; this form only edits them.
export default function TransactionFilters({ query, types, onApply }: TransactionFiltersProps) {
  const [form, setForm] = useState(() => queryToForm(query));
  const [errors, setErrors] = useState<Errors>({});
  const [isOpen, setIsOpen] = useState(false);
  // The Back button changes the address: the form follows it.
  const [shownQuery, setShownQuery] = useState(query);
  if (query !== shownQuery) {
    setShownQuery(query);
    setForm(queryToForm(query));
    setErrors({});
  }
  const inUse = new URLSearchParams(query).size;

  const field = (name: keyof TransactionFilterForm, label: string) => ({
    id: `filter-${name}`,
    label,
    value: form[name],
    onChange: (event: { target: { value: string } }) => setForm((before) => ({ ...before, [name]: event.target.value })),
    error: Boolean(errors[name]),
    helperText: errors[name],
  });
  const labelAbove = { inputLabel: { shrink: true } };
  const select = { select: true, slotProps: { ...labelAbove, select: { native: true } } };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found = check(form);
    setErrors(found);
    if (!Object.keys(found).length) onApply(formToQuery(form));
  };

  // A type in the address that this account has no rows of still shows.
  const options = [...new Set([...types, ...(form.type in transactionTypeNames ? [form.type as TransactionType] : [])])];

  return (
    <Box data-screen-only="">
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
        <Button variant="outlined" startIcon={<FilterListRounded />} aria-expanded={isOpen} aria-controls="transaction-filters" onClick={() => setIsOpen(!isOpen)}>
          {inUse ? t.filtersInUse(inUse) : t.filters}
        </Button>
        {inUse > 0 && (
          <Button variant="text" onClick={() => onApply("")}>
            {t.clear}
          </Button>
        )}
      </Stack>
      <Box component="form" id="transaction-filters" hidden={!isOpen} noValidate onSubmit={onSubmit} aria-label={t.filters} sx={{ mt: 3 }}>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" } }}>
          <TextField {...field("search", t.search)} slotProps={{ ...labelAbove, htmlInput: { maxLength: MAX_SEARCH_LENGTH, autoComplete: "off" } }} sx={{ gridColumn: { sm: "1 / -1" } }} />
          <TextField {...field("type", t.type)} {...select}>
            <option value="">{t.anyType}</option>
            {options.map((type) => (
              <option key={type} value={type}>{transactionTypeNames[type]}</option>
            ))}
          </TextField>
          <TextField {...field("direction", t.direction)} {...select}>
            <option value="">{t.anyDirection}</option>
            {Object.values(TransactionDirection).map((direction) => (
              <option key={direction} value={direction}>{directionNames[direction]}</option>
            ))}
          </TextField>
          <TextField {...field("from", t.from)} type="date" slotProps={labelAbove} />
          <TextField {...field("to", t.to)} type="date" slotProps={labelAbove} />
          <TextField {...field("min", t.min)} slotProps={{ ...labelAbove, htmlInput: { inputMode: "decimal", autoComplete: "off" } }} />
          <TextField {...field("max", t.max)} slotProps={{ ...labelAbove, htmlInput: { inputMode: "decimal", autoComplete: "off" } }} />
        </Box>
        <Button type="submit" variant="contained" sx={{ mt: 3, width: { xs: "100%", sm: "auto" } }}>
          {t.apply}
        </Button>
      </Box>
    </Box>
  );
}
