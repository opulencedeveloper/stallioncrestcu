import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { MemberProfile, MemberState } from "@/types/member";

const initialState: MemberState = { profile: null, error: null };

// The signed-in member's profile, loaded from GET /members/me. Never
// persisted; cleared on sign-out.
const memberSlice = createSlice({
  name: "member",
  initialState,
  reducers: {
    setProfile(state, action: PayloadAction<MemberProfile>) {
      state.profile = action.payload;
      state.error = null;
    },
    setError(state, action: PayloadAction<string | null>) {
      state.error = action.payload;
    },
    clear(state) {
      state.profile = null;
      state.error = null;
    },
  },
});

export const memberActions = memberSlice.actions;
export default memberSlice;
