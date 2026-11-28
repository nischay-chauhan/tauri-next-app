"use client";

import { useSyncExternalStore } from "react";
import { isTauriRuntime } from "@/lib/tauri";

const emptySubscribe = () => () => {};

export function useIsTauriRuntime(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => isTauriRuntime(),
    () => false
  );
}
