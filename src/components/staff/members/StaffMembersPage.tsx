"use client";

import SearchRounded from "@mui/icons-material/SearchRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import MemberStatusChip from "@/components/staff/members/MemberStatusChip";
import { DONE_PARAM, MEMBER_DELETED, STAFF_MEMBER_API } from "@/components/staff/members/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { staffMemberSearchContent as t } from "@/resources/staff-members";
import { StaffMemberRow, StaffMemberSearchPage } from "@/types/staff";
import { formatDate } from "@/utils/date";

// Matches config.staff.members.maxQueryLength.
const MAX_QUERY_LENGTH = 100;

// Find a member (D67; design.md §7, Phase 6A). The query lives in the
// address, so Back and reload keep it; 20 a page with "Show more".
export default function StaffMembersPage() {
  const params = useSearchParams();
  const router = useRouter();
  const query = params.get("q")?.trim() ?? "";
  const justDeleted = params.get(DONE_PARAM) === MEMBER_DELETED;
  // A new search starts from nothing: the field, the refusal and the list.
  return (
    <>
      <MemberSearch key={query} query={query} />
      {/* Above the footer line, which stays over every layer (design.md §9). */}
      <Snackbar open={justDeleted} autoHideDuration={6000} onClose={() => router.replace(ROUTES.STAFF_MEMBERS, { scroll: false })} message={t.deleted} data-testid="member-deleted" sx={{ bottom: { xs: 56, sm: 64 } }} />
    </>
  );
}

function MemberSearch({ query }: { query: string }) {
  const router = useRouter();
  const { isLoading, error, errorStatus, sendHttpRequest } = useHttp();
  const [text, setText] = useState(query);
  // The refusal of the query itself, in words under the field.
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [found, setFound] = useState<{ query: string; rows: StaffMemberRow[]; nextCursor: string | null } | null>(null);

  const load = useCallback(
    (cursor: string | null) =>
      sendHttpRequest({
        requestConfig: { url: STAFF_MEMBER_API.SEARCH(query, cursor), method: "GET" },
        successRes: (res) => {
          const page = res.data.data as StaffMemberSearchPage;
          setFieldError(null);
          setFound((before) => ({
            query,
            rows: cursor && before?.query === query ? [...before.rows, ...page.members.filter(({ id }) => !before.rows.some((row) => row.id === id))] : page.members,
            nextCursor: page.nextCursor,
          }));
        },
        // A query the search can't use: said under the field (400, field q).
        errorRes: ({ status, data }) => {
          if (status !== 400 || cursor || (data.data as { field?: string } | null)?.field !== "q") return;
          setFound(null);
          setFieldError(data.description);
          return false;
        },
      }),
    [query, sendHttpRequest],
  );

  useEffect(() => {
    if (query) load(null);
  }, [load, query]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = text.trim();
    if (!next) {
      setFieldError(t.helper);
      document.getElementById("member-query")?.focus();
      return;
    }
    if (next === query) load(null);
    else router.push(ROUTES.STAFF_MEMBER_SEARCH(next));
  };

  const rows = found?.query === query ? found.rows : null;

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            {!query && <Typography color="textSecondary" data-testid="member-search-intro">{t.intro}</Typography>}
          </Stack>
          <Box component="form" role="search" method="get" noValidate onSubmit={submit} sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 2 }}>
            <TextField
              id="member-query"
              name="q"
              label={t.field}
              value={text}
              onChange={(event) => setText(event.target.value)}
              error={Boolean(fieldError)}
              helperText={fieldError ?? t.helper}
              sx={{ flex: "1 1 280px", minWidth: 0 }}
              slotProps={{ htmlInput: { maxLength: MAX_QUERY_LENGTH, autoComplete: "off", spellCheck: false, "data-testid": "member-query" } }}
            />
            <Button type="submit" variant="contained" startIcon={<SearchRounded />} disabled={isLoading} sx={{ minHeight: 56, flex: "none" }} data-testid="member-search">
              {t.search}
            </Button>
          </Box>
          {error && !fieldError && <StaffLoadError message={error} status={errorStatus} onRetry={() => load(rows?.length ? (found?.nextCursor ?? null) : null)} />}
          {query && !rows && !error && !fieldError && (
            <Stack spacing={1} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="rounded" height={72} />
              <Skeleton variant="rounded" height={72} />
            </Stack>
          )}
          {rows && rows.length === 0 && (
            <Typography role="status" data-testid="member-search-empty">
              {t.none}
            </Typography>
          )}
          {rows && rows.length > 0 && (
            <Card>
              <CardContent sx={{ p: { xs: 1, sm: 2 }, "&:last-child": { pb: { xs: 1, sm: 2 } } }}>
                <Box component="ul" aria-label={t.results} data-testid="member-results" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {rows.map((row, index) => (
                    <Box component="li" key={row.id} data-testid="member-row" sx={{ borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}>
                      <Link
                        href={ROUTES.STAFF_MEMBER(row.id)}
                        underline="none"
                        sx={{
                          display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2, rowGap: 1, minHeight: 48, py: 1.5, px: 1, borderRadius: 1, color: "text.primary",
                          "&:hover": { bgcolor: "surfaceContainer" },
                          "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: -3 },
                        }}
                      >
                        <Box component="span" sx={{ flex: "1 1 220px", minWidth: 0 }}>
                          <Typography component="span" sx={{ display: "block", fontWeight: 600, color: "primary.main", overflowWrap: "anywhere" }}>
                            {row.firstName} {row.lastName}
                          </Typography>
                          <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block", overflowWrap: "anywhere" }}>
                            <span className="tabular">{t.memberNumber(row.memberNumber)}</span> · {row.maskedEmail} · {t.joined(formatDate(row.joinedOn))}
                          </Typography>
                        </Box>
                        <MemberStatusChip status={row.status} />
                      </Link>
                    </Box>
                  ))}
                </Box>
                {found?.nextCursor && (
                  <Button variant="outlined" onClick={() => load(found.nextCursor)} disabled={isLoading} sx={{ m: 1 }} data-testid="member-more">
                    {isLoading ? t.loadingMore : t.showMore}
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
