/**
 * Categories Repository
 *
 * CRUD operations for user categories with tenant scoping.
 */
import { Effect } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";
import type { UserId, CategoryId, Category } from "@plutus/db/schema";
import { NotFoundError, DatabaseError } from "../lib/errors.js";
import { createActivity } from "../lib/activity.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "../lib/schemas.js";

const mapRow = (row: Record<string, unknown>): Category => ({
  id: row.id as CategoryId,
  userId: row.user_id as UserId,
  name: row.name as string,
  icon: row.icon as string,
  color: row.color as string,
  type: row.type as "expense" | "income",
  isDefault: row.is_default as boolean,
  createdAt: new Date(row.created_at as string),
  updatedAt: new Date(row.updated_at as string),
});

const DEFAULT_CATEGORIES = [
  { name: "Food", icon: "🍔", color: "#ef4444", type: "expense" },
  { name: "Transport", icon: "🚗", color: "#f97316", type: "expense" },
  { name: "Bills", icon: "📄", color: "#eab308", type: "expense" },
  { name: "Entertainment", icon: "🎮", color: "#22c55e", type: "expense" },
  { name: "Shopping", icon: "🛍️", color: "#06b6d4", type: "expense" },
  { name: "Health", icon: "💊", color: "#3b82f6", type: "expense" },
  { name: "Utilities", icon: "💡", color: "#8b5cf6", type: "expense" },
  { name: "Income", icon: "💰", color: "#10b981", type: "income" },
] as const;

const seedDefaultCategories = (userId: UserId) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* sql`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const existing = yield* sql`
					SELECT 1 FROM categories WHERE user_id = ${userId} LIMIT 1
				`;
        if (existing.length > 0) return;

        const now = new Date().toISOString();
        for (const category of DEFAULT_CATEGORIES) {
          yield* sql`
						INSERT INTO categories (id, user_id, name, icon, color, type, is_default, created_at, updated_at)
						VALUES (
							${crypto.randomUUID()}, ${userId}, ${category.name}, ${category.icon},
							${category.color}, ${category.type}, true, ${now}, ${now}
						)
					`;
        }
      }),
    );
  }).pipe(
    Effect.mapError(
      (e) => new DatabaseError({ operation: "seedDefaultCategories", message: String(e) }),
    ),
  );

export const listCategories = (userId: UserId, limit = 100, offset = 0) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    yield* seedDefaultCategories(userId);
    const rows = yield* sql`
			SELECT * FROM categories
			WHERE user_id = ${userId}
			ORDER BY is_default DESC, name ASC
			LIMIT ${limit} OFFSET ${offset}
		`.pipe(
      Effect.mapError(
        (e) => new DatabaseError({ operation: "listCategories", message: String(e) }),
      ),
    );

    return rows.map(mapRow);
  });

export const getCategory = (userId: UserId, categoryId: CategoryId) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    const rows = yield* sql`
			SELECT * FROM categories
			WHERE id = ${categoryId} AND user_id = ${userId}
		`.pipe(
      Effect.mapError((e) => new DatabaseError({ operation: "getCategory", message: String(e) })),
    );

    if (rows.length === 0) {
      return yield* Effect.fail(new NotFoundError({ resource: "Category", id: categoryId }));
    }

    return mapRow(rows[0]);
  });

export const createCategory = (userId: UserId, input: CreateCategoryInput) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    const id = crypto.randomUUID() as CategoryId;
    const now = new Date().toISOString();

    const rows = yield* sql`
			INSERT INTO categories (id, user_id, name, icon, color, type, is_default, created_at, updated_at)
			VALUES (${id}, ${userId}, ${input.name}, ${input.icon}, ${input.color}, ${input.type}, ${input.isDefault ?? false}, ${now}, ${now})
			RETURNING *
		`.pipe(
      Effect.mapError(
        (e) => new DatabaseError({ operation: "createCategory", message: String(e) }),
      ),
    );

    yield* createActivity({
      userId,
      type: "category.created",
      entityId: id,
      entityType: "category",
      description: `Created category "${input.name}"`,
      metadata: { type: input.type },
    });

    return mapRow(rows[0]);
  });

export const updateCategory = (
  userId: UserId,
  categoryId: CategoryId,
  input: UpdateCategoryInput,
) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;

    const existing = yield* getCategory(userId, categoryId);

    const updates: string[] = [];
    const values: unknown[] = [];

    if (input.name !== undefined) {
      updates.push("name");
      values.push(input.name);
    }
    if (input.icon !== undefined) {
      updates.push("icon");
      values.push(input.icon);
    }
    if (input.color !== undefined) {
      updates.push("color");
      values.push(input.color);
    }
    if (input.type !== undefined) {
      updates.push("type");
      values.push(input.type);
    }
    if (input.isDefault !== undefined) {
      updates.push("is_default");
      values.push(input.isDefault);
    }

    if (updates.length === 0) {
      return existing;
    }

    const changes: Record<string, unknown> = {};
    updates.forEach((column, index) => {
      changes[column] = values[index];
    });
    changes.updated_at = new Date().toISOString();

    const rows = yield* sql`
			UPDATE categories
			SET ${sql.update(changes)}
			WHERE id = ${categoryId} AND user_id = ${userId}
			RETURNING *
		`.pipe(
      Effect.mapError(
        (e) => new DatabaseError({ operation: "updateCategory", message: String(e) }),
      ),
    );

    yield* createActivity({
      userId,
      type: "category.updated",
      entityId: categoryId,
      entityType: "category",
      description: `Updated category "${input.name ?? existing.name}"`,
    });

    return mapRow(rows[0]);
  });

export const deleteCategory = (userId: UserId, categoryId: CategoryId) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;

    const existing = yield* getCategory(userId, categoryId);

    yield* sql`
			DELETE FROM categories
			WHERE id = ${categoryId} AND user_id = ${userId}
		`.pipe(
      Effect.mapError(
        (e) => new DatabaseError({ operation: "deleteCategory", message: String(e) }),
      ),
    );

    yield* createActivity({
      userId,
      type: "category.deleted",
      entityId: categoryId,
      entityType: "category",
      description: `Deleted category "${existing.name}"`,
    });

    return { success: true };
  });

export const getCategoriesByType = (userId: UserId, type: "expense" | "income") =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    yield* seedDefaultCategories(userId);
    const rows = yield* sql`
			SELECT * FROM categories
			WHERE user_id = ${userId} AND type = ${type}
			ORDER BY is_default DESC, name ASC
		`.pipe(
      Effect.mapError(
        (e) => new DatabaseError({ operation: "getCategoriesByType", message: String(e) }),
      ),
    );

    return rows.map(mapRow);
  });
