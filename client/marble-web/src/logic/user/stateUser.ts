import { create } from "zustand";
import { Token, User } from "@internal/intrCmnTypes";

interface userState {
  currentUser: User | null;
  accessToken: Token | null;
  setAccessToken: (token: Token | null) => void;
  setUserData: (newUser: User | null) => void;
  resetUserData: () => void;
}

const initialUserStates = {
  currentUser: null,
  accessToken: null,
};
export const AppUser = create<userState>((set) => ({
  ...initialUserStates,
  setAccessToken: (token: Token | null) => set({ accessToken: token }),
  setUserData: (newUser: User | null) => set({ currentUser: newUser }),
  resetUserData: () => set(initialUserStates),
}));
