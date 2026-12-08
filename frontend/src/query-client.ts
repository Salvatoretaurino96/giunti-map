import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/src/api";
import { storage } from "@/src/utils/storage";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 7 * 24 * 60 * 60 * 1000,
      networkMode: "offlineFirst",
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

// Offline: last data seen (armadi, schemi, ribattiture, registro) is kept on the device and shown without signal.
export const persister = createAsyncStoragePersister({
  storage: {
    getItem: async (k: string) => (await storage.getItem(k, null)) as string | null,
    setItem: async (k: string, v: string) => {
      await storage.setItem(k, v);
    },
    removeItem: async (k: string) => {
      await storage.removeItem(k);
    },
  },
  key: "cogepapp-cache",
  throttleTime: 2000,
});
