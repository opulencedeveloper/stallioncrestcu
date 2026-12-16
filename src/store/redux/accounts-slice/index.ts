import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { AccountList, AccountsState } from "@/types/account";

const initialState: AccountsState = { accounts: null, today: null, balancesHidden: false };

// The signed-in member's accounts, from GET /accounts. Never persisted;
// cleared on sign-out.
const accountsSlice = createSlice({
  name: "accounts",
  initialState,
  reducers: {
    setAccounts(state, action: PayloadAction<AccountList>) {
      state.accounts = action.payload.accounts;
      state.today = action.payload.today;
    },
    // Money moved: no page may show the old balances while it loads them.
    forgetAccounts(state) {
      state.accounts = null;
    },
    toggleBalances(state) {
      state.balancesHidden = !state.balancesHidden;
    },
    clear: () => initialState,
  },
});

export const accountsActions = accountsSlice.actions;
export default accountsSlice;
