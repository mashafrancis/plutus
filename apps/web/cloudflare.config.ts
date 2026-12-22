import type { CloudflareConfig } from "@cloudflare/vite-plugin";

export default {
  worker: {
    name: "plutus",
    compatibilityDate: "2026-03-31",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      headSamplingRate: 1,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        invocationLogs: true,
      },
    },
  },
} satisfies CloudflareConfig;
