"use client";

import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import ErrorRounded from "@mui/icons-material/ErrorRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import StatusChip from "@/components/shared/StatusChip";
import TransferSummary from "@/components/transfers/TransferSummary";
import { STAFF_AUDIT_API } from "@/components/staff/audit/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { useHttp } from "@/hooks/useHttp";
import { auditContent as t, auditOutcomeNames } from "@/resources/audit";
import { staffRoleLabels } from "@/resources/staff";
import { AuditChoices, AuditFilters, AuditPage, AuditRow } from "@/types/audit";
import { formatEventTime } from "@/utils/date";
import { AuditOutcome, StaffRole } from "@/utils/enum";

const FILTERS: (keyof AuditFilters)[] = ["from", "to", "action", "outcome", "actor", "member"];
const EMPTY: AuditFilters = { from: "", to: "", action: "", outcome: "", actor: "", member: "" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const select = { select: true, slotProps: { inputLabel: { shrink: true }, select: { native: true } } } as const;

const filtersOf = (params: URLSearchParams): AuditFilters => Object.fromEntries(FILTERS.map((name) => [name, params.get(name) ?? ""])) as unknown as AuditFilters;
const queryOf = (filters: AuditFilters, cursor?: number | null) => {
  const params = new URLSearchParams();
  for (const name of FILTERS) if (filters[name].trim()) params.set(name, filters[name].trim());
  if (cursor) params.set("cursor", String(cursor));
  return params.toString();
};
const roleWords = (role: string | null) => (role && role in staffRoleLabels ? staffRoleLabels[role as StaffRole] : role);

// Long ids break anywhere rather than push the page sideways at 320 px.
const wrapping = { whiteSpace: "normal", overflowWrap: "anywhere" } as const;

// One record: the summary line, and a detail that opens (keyboard too).
function AuditRecord({ row }: { row: AuditRow }) {
  const changes = Object.entries(row.detail.changes);
  return (
    <Accordion disableGutters variant="outlined" component="li" data-testid="audit-row" data-action={row.action} data-outcome={row.outcome} sx={{ "&:before": { display: "none" }, "& + &": { borderTop: 0 } }}>
      <AccordionSummary expandIcon={<ExpandMoreRounded />} aria-controls={`audit-${row.id}-detail`} id={`audit-${row.id}`} sx={{ minHeight: 56, "& .MuiAccordionSummary-content": { minWidth: 0, my: 1.5 } }}>
        <Stack spacing={0.5} sx={{ minWidth: 0, width: "100%" }}>
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 1.5, rowGap: 0.5 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }} data-testid="audit-action">{row.actionWords}</Typography>
            <StatusChip label={auditOutcomeNames[row.outcome]} tone={row.outcome === AuditOutcome.Success ? "success" : "error"} testId="audit-outcome" />
          </Stack>
          <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
            {formatEventTime(row.at)} · <span data-testid="audit-actor">{t.actor_(row.actor.kind, row.actor.name, roleWords(row.actor.role))}</span>
            {row.target && (
              <>
                {" · "}
                <span data-testid="audit-target">{`${row.target.kind} ${row.target.label}`}</span>
              </>
            )}
          </Typography>
          <Typography variant="body2" data-testid="audit-hash" data-intact={row.intact} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, color: row.intact ? "success.main" : "error.main" }}>
            {row.intact ? <CheckCircleRounded fontSize="small" aria-hidden="true" /> : <ErrorRounded fontSize="small" aria-hidden="true" />}
            {row.intact ? t.intact : t.broken}
          </Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails id={`audit-${row.id}-detail`} role="region" aria-labelledby={`audit-${row.id}`} data-testid="audit-detail">
        <TransferSummary
          rows={[
            [t.rows.ip, row.detail.ip ?? t.none],
            [t.rows.userAgent, row.detail.userAgent ?? t.none],
            [t.rows.requestId, <Box component="span" key="request" className="tabular" sx={wrapping}>{row.detail.requestId ?? t.none}</Box>],
            [t.rows.session, <Box component="span" key="session" className="tabular" sx={wrapping}>{row.detail.session ?? t.none}</Box>],
            [t.rows.reason, row.detail.reason ? t.words(row.detail.reason) : t.none],
            ...changes.map(([name, value]): [string, string] => [t.words(name), Array.isArray(value) ? value.join(", ") : String(value)]),
          ]}
        />
      </AccordionDetails>
    </Accordion>
  );
}

// The audit log (D78; design.md, Phase 6B): newest first, 50 a page,
// filters in the address so Back and reload keep them. Support see only
// their own actions: the staff filter is fixed to them. Read only.
export default function AuditLogPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = queryOf(filtersOf(params));
  const choicesHttp = useHttp();
  const { sendHttpRequest: askChoices } = choicesHttp;
  const { isLoading, error, errorStatus, sendHttpRequest } = useHttp();
  const [choices, setChoices] = useState<AuditChoices | null>(null);
  const [form, setForm] = useState<AuditFilters>(() => filtersOf(params));
  const [shownQuery, setShownQuery] = useState(query);
  const [page, setPage] = useState<{ query: string; rows: AuditRow[]; nextCursor: number | null; ownOnly: boolean } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof AuditFilters, string>>>({});

  // Back or Forward to other filters: the form follows the address.
  if (query !== shownQuery) {
    setShownQuery(query);
    setForm(filtersOf(params));
  }

  useEffect(() => {
    askChoices({ requestConfig: { url: STAFF_AUDIT_API.CHOICES, method: "GET" }, successRes: (res) => setChoices(res.data.data as AuditChoices) });
  }, [askChoices]);

  const load = useCallback(
    (cursor: number | null) =>
      sendHttpRequest({
        requestConfig: { url: STAFF_AUDIT_API.PAGE(queryOf(filtersOf(new URLSearchParams(query)), cursor)), method: "GET" },
        successRes: (res) => {
          const answer = res.data.data as AuditPage;
          setErrors({});
          setPage((before) => ({
            query,
            rows: cursor && before?.query === query ? [...before.rows, ...answer.records.filter(({ id }) => !before.rows.some((row) => row.id === id))] : answer.records,
            nextCursor: answer.nextCursor,
            ownOnly: answer.ownOnly,
          }));
        },
        errorRes: ({ status, data }) => {
          // A filter the server refused: under its field.
          if (status !== 400 || !Array.isArray(data.data)) return;
          const found: typeof errors = {};
          for (const { field, message } of data.data as { field: string; message: string }[]) if ((FILTERS as string[]).includes(field)) found[field as keyof AuditFilters] ??= message;
          setErrors(found);
          setPage((before) => ({ query, rows: [], nextCursor: null, ownOnly: before?.ownOnly ?? false }));
          return false;
        },
      }),
    [query, sendHttpRequest],
  );

  useEffect(() => {
    load(null);
  }, [load]);

  // Support: the answer says so, and the staff list holds only them.
  const ownOnly = Boolean(page?.ownOnly);
  const me = ownOnly ? (choices?.actors[0] ?? null) : null;

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (form.from && !DATE.test(form.from)) found.from = t.dateError;
    if (form.to && !DATE.test(form.to)) found.to = t.dateError;
    if (!found.from && !found.to && form.from && form.to && form.from > form.to) found.to = t.rangeError;
    setErrors(found);
    const first = FILTERS.find((name) => found[name]);
    if (first) {
      document.getElementById(`audit-${first}`)?.focus();
      return;
    }
    // Support's own filter is theirs already: never sent.
    const next = queryOf({ ...form, actor: ownOnly ? "" : form.actor });
    router.push(next ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  const clear = () => {
    setForm(EMPTY);
    setErrors({});
    router.push(pathname, { scroll: false });
  };

  const change = (name: keyof AuditFilters, value: string) => setForm((before) => ({ ...before, [name]: value }));
  const rows = page?.query === query ? page.rows : null;

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{ownOnly ? t.introOwn : t.intro}</Typography>
          </Stack>
          <Card component="section" aria-labelledby="audit-filters-title">
            <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
              <Typography id="audit-filters-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 2 }}>{t.filters}</Typography>
              <Box component="form" method="get" noValidate onSubmit={apply} aria-labelledby="audit-filters-title">
                <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" } }}>
                  <TextField id="audit-from" type="date" label={t.from} value={form.from} onChange={(event) => change("from", event.target.value)} error={Boolean(errors.from)} helperText={errors.from} slotProps={{ inputLabel: { shrink: true }, htmlInput: { "data-testid": "audit-from" } }} />
                  <TextField id="audit-to" type="date" label={t.to} value={form.to} onChange={(event) => change("to", event.target.value)} error={Boolean(errors.to)} helperText={errors.to} slotProps={{ inputLabel: { shrink: true }, htmlInput: { "data-testid": "audit-to" } }} />
                  <TextField id="audit-action" label={t.action} value={form.action} onChange={(event) => change("action", event.target.value)} error={Boolean(errors.action)} helperText={errors.action} {...select} slotProps={{ ...select.slotProps, htmlInput: { "data-testid": "audit-action-filter" } }}>
                    <option value="">{t.anyAction}</option>
                    {choices?.actions.map((each) => (
                      <option key={each.value} value={each.value}>{each.words}</option>
                    ))}
                    {!choices && form.action && <option value={form.action}>{form.action}</option>}
                  </TextField>
                  <TextField id="audit-outcome" label={t.outcome} value={form.outcome} onChange={(event) => change("outcome", event.target.value)} error={Boolean(errors.outcome)} helperText={errors.outcome} {...select} slotProps={{ ...select.slotProps, htmlInput: { "data-testid": "audit-outcome-filter" } }}>
                    <option value="">{t.anyOutcome}</option>
                    {Object.values(AuditOutcome).map((each) => (
                      <option key={each} value={each}>{auditOutcomeNames[each]}</option>
                    ))}
                  </TextField>
                  <TextField
                    id="audit-actor"
                    label={t.actor}
                    value={ownOnly ? (me?.id ?? "") : form.actor}
                    onChange={(event) => change("actor", event.target.value)}
                    error={Boolean(errors.actor)}
                    helperText={errors.actor}
                    disabled={ownOnly}
                    {...select}
                    slotProps={{ ...select.slotProps, htmlInput: { "data-testid": "audit-actor-filter" } }}
                  >
                    {!ownOnly && <option value="">{t.anyActor}</option>}
                    {choices?.actors.map((each) => (
                      <option key={each.id} value={each.id}>{`${each.name} · ${roleWords(each.role)}`}</option>
                    ))}
                  </TextField>
                  <TextField
                    id="audit-member"
                    label={t.member}
                    value={form.member}
                    onChange={(event) => change("member", event.target.value)}
                    error={Boolean(errors.member)}
                    helperText={errors.member ?? t.memberHelp}
                    slotProps={{ htmlInput: { autoComplete: "off", maxLength: 16, "data-testid": "audit-member" } }}
                  />
                </Box>
                <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, mt: 2 }}>
                  <Button type="submit" variant="contained" data-testid="audit-apply">{t.apply}</Button>
                  <Button variant="text" onClick={clear} data-testid="audit-clear">{t.clear}</Button>
                </Stack>
              </Box>
            </CardContent>
          </Card>
          {error && !Object.keys(errors).length && <StaffLoadError message={error} status={errorStatus} onRetry={() => load(null)} />}
          {!rows && !error && (
            <Stack spacing={1} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="rounded" height={72} />
              <Skeleton variant="rounded" height={72} />
            </Stack>
          )}
          {rows?.length === 0 && <Typography data-testid="audit-empty">{t.empty}</Typography>}
          {rows && rows.length > 0 && (
            <Stack spacing={2}>
              <Typography color="textSecondary" role="status" data-testid="audit-shown">{t.shown(rows.length)}</Typography>
              <Box component="ul" aria-label={t.title} data-testid="audit-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
                {rows.map((row) => (
                  <AuditRecord key={row.id} row={row} />
                ))}
              </Box>
              {page?.nextCursor && (
                <Button variant="outlined" onClick={() => load(page.nextCursor)} disabled={isLoading} sx={{ alignSelf: { xs: "stretch", sm: "center" } }}>
                  {isLoading ? t.loadingMore : t.showMore}
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
