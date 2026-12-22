import { Schema } from "effect";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const Email = Schema.String.pipe(
  Schema.check(Schema.isPattern(EMAIL_REGEX, { message: "Invalid email address" })),
);
