import { MapleBrowser } from "@maple-dev/browser";

const VCS_REPOSITORY_URL = "https://github.com/mashafrancis/plutus";
const SERVICE_NAME = "plutus-web";

function getDeploymentEnvironment(): string {
  if (typeof import.meta !== "undefined") {
    const mode = (import.meta as { env?: { MODE?: string; PROD?: boolean } }).env;
    if (mode?.PROD) {
      return "production";
    }
    if (mode?.MODE) {
      return mode.MODE;
    }
  }
  return "local";
}

function getVcsRevision(): string | undefined {
  if (typeof import.meta !== "undefined") {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    return (
      env?.VITE_VERCEL_GIT_COMMIT_SHA ??
      env?.VITE_CF_PAGES_COMMIT_SHA ??
      env?.VITE_GITHUB_SHA
    );
  }
  return undefined;
}

let initialized = false;

export function initMapleBrowserObservability(): void {
  if (initialized || typeof window === "undefined") {
    return;
  }

  const ingestKey = import.meta.env.VITE_MAPLE_INGEST_KEY;
  const ingestEndpoint = import.meta.env.VITE_MAPLE_INGEST_ENDPOINT;

  if (!ingestKey) {
    if (import.meta.env.DEV) {
      console.info("[Maple] No VITE_MAPLE_INGEST_KEY set, skipping browser telemetry");
    }
    return;
  }

  initialized = true;

  const revision = getVcsRevision();
  const environment = getDeploymentEnvironment();

  const convexUrl = import.meta.env.VITE_CONVEX_URL;
  const convexSiteUrl = import.meta.env.VITE_CONVEX_SITE_URL;
  const propagateUrls: string[] = [];

  if (convexUrl) {
    propagateUrls.push(convexUrl);
  }
  if (convexSiteUrl) {
    propagateUrls.push(convexSiteUrl);
  }

  MapleBrowser.init({
    ingestKey,
    ...(ingestEndpoint && { endpoint: ingestEndpoint }),
    serviceName: SERVICE_NAME,
    region: "us",
    environment,
    resourceAttributes: {
      "vcs.repository.url.full": VCS_REPOSITORY_URL,
      ...(revision && { "service.version": revision }),
      ...(revision && { "vcs.ref.head.revision": revision }),
    },
    webVitals: true,
    tracing: {
      captureErrors: true,
      propagateTraceHeaderCorsUrls: propagateUrls,
    },
    replay: {
      enabled: true,
      sampleRate: 0.1,
      onErrorSampleRate: 1.0,
    },
    privacy: {
      maskAllInputs: true,
    },
  });
}

export function trackMapleEvent(
  name: string,
  props?: Record<string, string | number | boolean>,
): void {
  if (!initialized || typeof window === "undefined") {
    return;
  }

  MapleBrowser.track(name, props);
}

export function identifyMapleUser(
  userId: string,
  traits?: { email?: string; groupId?: string; groupName?: string },
): void {
  if (!initialized || typeof window === "undefined") {
    return;
  }

  MapleBrowser.identify({
    id: userId,
    ...(traits?.email && { email: traits.email }),
    ...(traits?.groupId && { groupId: traits.groupId }),
    ...(traits?.groupName && { groupName: traits.groupName }),
  });
}

export function clearMapleUser(): void {
  if (!initialized || typeof window === "undefined") {
    return;
  }

  MapleBrowser.identify(null);
}
