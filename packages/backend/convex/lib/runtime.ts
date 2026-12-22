import type { GenericMutationCtx, GenericQueryCtx } from "convex/server";
import { ConvexError } from "convex/values";
import { Effect, Layer, ManagedRuntime, References } from "effect";
import type { LogLevel } from "effect/LogLevel";

import type { DataModel } from "../_generated/dataModel";
import type { ForbiddenError, NotFoundError } from "../schemas/errors";
import { parseCurrentConvexEnvironment } from "./constants";
import { CurrentSession, fetchCurrentSession } from "./currentSession";
import { recordLog, withSpan } from "./telemetry";

const MINIMUM_LOG_LEVEL: LogLevel = (() => {
  const environment = parseCurrentConvexEnvironment();

  if (environment === "test") {
    return "None";
  }

  if (process.env.LOG_LEVEL === "DEBUG") {
    return "Debug";
  }

  return "Info";
})();

const RuntimeServer = (ctx: GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>) =>
  ManagedRuntime.make(Layer.mergeAll(Layer.effect(CurrentSession, fetchCurrentSession(ctx))));

export const runWithEffect = <A, E>(
  ctx: GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>,
  effect: Effect.Effect<A, E | ForbiddenError | NotFoundError, CurrentSession>,
  operationName = "convex.handler",
) =>
  withSpan(operationName, { "convex.operation": operationName }, async () => {
    recordLog(`Starting ${operationName}`, "INFO", {
      "operation.name": operationName,
    });

    return RuntimeServer(ctx).runPromise(
      effect.pipe(
        Effect.catchTag("ForbiddenError", () =>
          Effect.die(new ConvexError({ kind: "authorization", status: 401 })),
        ),
        Effect.catchTag("NotFoundError", () =>
          Effect.die(new ConvexError({ kind: "not-found", status: 404 })),
        ),
        // Log unknown error for visibility
        Effect.tapError((error) => Effect.logError(error)),
        Effect.provideService(References.MinimumLogLevel, MINIMUM_LOG_LEVEL),
      ),
    );
  });
