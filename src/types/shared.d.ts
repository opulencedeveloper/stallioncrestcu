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

// Mirrors config.demo (src/lib/server/config/index.ts).
export interface DemoRouting {
  routingNumber: string;
  routingLabel: string;
}
