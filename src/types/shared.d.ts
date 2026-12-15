import { ReactNode } from "react";

export interface ChildrenProps {
  children: ReactNode;
}

export interface ThemeRegistryProps {
  nonce: string | undefined;
  children: ReactNode;
}

export interface RequestErrorsState {
  errors: Record<string, string>;
  retryCount: number;
}
