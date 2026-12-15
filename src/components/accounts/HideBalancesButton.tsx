"use client";

import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import Button from "@mui/material/Button";
import { useDispatch, useSelector } from "react-redux";
import { accountsContent as t } from "@/resources/accounts";
import { AppDispatch, RootState } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";

export default function HideBalancesButton() {
  const dispatch = useDispatch<AppDispatch>();
  const hidden = useSelector((state: RootState) => state.accounts.balancesHidden);
  return (
    <Button variant="text" startIcon={hidden ? <VisibilityRounded /> : <VisibilityOffRounded />} onClick={() => dispatch(accountsActions.toggleBalances())} sx={{ px: 1.5 }}>
      {hidden ? t.showBalances : t.hideBalances}
    </Button>
  );
}
