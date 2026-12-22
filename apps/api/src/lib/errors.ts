/**
 * API Error Types
 * 
 * Typed Effect errors for API operations.
 */
import { Schema } from "effect"

export class UnauthorizedError extends Schema.TaggedError<UnauthorizedError>()(
	"UnauthorizedError",
	{
		message: Schema.String,
	},
) {}

export class NotFoundError extends Schema.TaggedError<NotFoundError>()(
	"NotFoundError",
	{
		resource: Schema.String,
		id: Schema.String,
	},
) {}

export class ValidationError extends Schema.TaggedError<ValidationError>()(
	"ValidationError",
	{
		field: Schema.String,
		message: Schema.String,
	},
) {}

export class ForbiddenError extends Schema.TaggedError<ForbiddenError>()(
	"ForbiddenError",
	{
		message: Schema.String,
	},
) {}

export class DatabaseError extends Schema.TaggedError<DatabaseError>()(
	"DatabaseError",
	{
		operation: Schema.String,
		message: Schema.String,
	},
) {}

export class ExternalServiceError extends Schema.TaggedError<ExternalServiceError>()(
	"ExternalServiceError",
	{
		service: Schema.String,
		message: Schema.String,
	},
) {}

export type ApiError =
	| UnauthorizedError
	| NotFoundError
	| ValidationError
	| ForbiddenError
	| DatabaseError
	| ExternalServiceError
