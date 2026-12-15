import { combineReducers, configureStore } from "@reduxjs/toolkit";
import accountsSlice from "./accounts-slice";
import memberSlice from "./member-slice";
import requestErrorsSlice from "./request-errors-slice";

// Nothing is persisted: every slice is loaded fresh from the API, and no
// token ever lives in the store (CONVENTIONS.md C11).
const rootReducer = combineReducers({
  accounts: accountsSlice.reducer,
  member: memberSlice.reducer,
  requestErrors: requestErrorsSlice.reducer,
});

// A new store per browser tab (see ClientProvider): a module-level store
// on the server would be shared by every request.
export const makeStore = () =>
  configureStore({
    reducer: rootReducer,
    devTools: process.env.NODE_ENV !== "production",
  });

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
