import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
  clientPrefix: "VITE_",
  client: {
    VITE_CONVEX_URL: z.url(),
    VITE_CONVEX_SITE_URL: z.url(),
    VITE_MAPLE_INGEST_KEY: z.string().optional(),
    VITE_MAPLE_INGEST_ENDPOINT: z.url().optional(),
  },
  runtimeEnv: (import.meta as unknown as { env: Record<string, string> }).env,
  emptyStringAsUndefined: true,
});
