"use client";

import { useState } from "react";
import { Provider } from "react-redux";
import { makeStore } from "@/store/redux";
import { ChildrenProps } from "@/types/shared";

export default function ClientProvider({ children }: ChildrenProps) {
  const [store] = useState(makeStore);
  return <Provider store={store}>{children}</Provider>;
}
