/**
 * Categories Repository
 *
 * CRUD operations for user categories with tenant scoping.
 */
import { Effect } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";
import type { UserId, CategoryId, Category } from "@plutus/db/schema";
import { NotFoundError, DatabaseError, ValidationError } from "../lib/errors.js";
import { createActivity } from "../lib/activity.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "../lib/schemas.js";
import { applyBalanceEffects } from "./transactions.js";

const mapRow = (row: Record<string, unknown>): Category => ({
  id: row.id as CategoryId,
  userId: row.user_id as UserId,
  name: row.name as string,
  icon: row.icon as string,
  color: row.color as string,
  type: row.type as "expense" | "income",
  isDefault: row.is_default as boolean,
  sortOrder: Number(row.sort_order ?? 0),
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
			WHERE user_id = ${userId} AND deleted_at IS NULL
			ORDER BY sort_order ASC, is_default DESC, name ASC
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
			WHERE id = ${categoryId} AND user_id = ${userId} AND deleted_at IS NULL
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
			INSERT INTO categories (id, user_id, name, icon, color, type, is_default, sort_order, created_at, updated_at)
			VALUES (
				${id}, ${userId}, ${input.name}, ${input.icon}, ${input.color}, ${input.type}, ${input.isDefault ?? false},
				COALESCE((SELECT MAX(sort_order) + 1 FROM categories WHERE user_id = ${userId} AND type = ${input.type} AND deleted_at IS NULL), 0),
				${now}, ${now}
			)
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
    if (input.sortOrder !== undefined) {
      updates.push("sort_order");
      values.push(input.sortOrder);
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
			WHERE id = ${categoryId} AND user_id = ${userId} AND deleted_at IS NULL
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

/**
 * Soft-deletes a category and the live rows that would break without it:
 * transactions, subscriptions, Quick Add templates, and budgets. They share
 * one deleted_at stamp so undo restores the same set. An optional reassignTo
 * moves transactions, subscriptions, and templates instead of hiding them.
 */
export const deleteCategory = (userId: UserId, categoryId: CategoryId, reassignTo?: string | null) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;

    const existing = yield* getCategory(userId, categoryId);

    if (reassignTo) {
      if (reassignTo === categoryId) {
        return yield* Effect.fail(
          new ValidationError({ field: "reassignTo", message: "Choose a different category to move transactions to" }),
        );
      }
      const target = yield* getCategory(userId, reassignTo as CategoryId);
      if (target.type !== existing.type) {
        return yield* Effect.fail(
          new ValidationError({ field: "reassignTo", message: `Choose another ${existing.type} category` }),
        );
      }
    }

    const stamp = new Date().toISOString();

    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          if (reassignTo) {
            yield* sql`UPDATE transactions SET category_id = ${reassignTo}, updated_at = ${stamp} WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL`;
            yield* sql`UPDATE subscriptions SET category_id = ${reassignTo}, updated_at = ${stamp} WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL`;
            yield* sql`UPDATE quick_add_templates SET category_id = ${reassignTo}, updated_at = ${stamp} WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL`;
          } else {
            const doomed = yield* sql`
							UPDATE transactions
							SET deleted_at = ${stamp}, updated_at = ${stamp}
							WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL
							RETURNING *
						`;
            yield* sql`UPDATE subscriptions SET deleted_at = ${stamp}, updated_at = ${stamp} WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL`;
            yield* sql`UPDATE quick_add_templates SET deleted_at = ${stamp}, updated_at = ${stamp} WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL`;
            const deleted = yield* sql`
							UPDATE categories
							SET deleted_at = ${stamp}, updated_at = ${stamp}
							WHERE id = ${categoryId} AND user_id = ${userId} AND deleted_at IS NULL
							RETURNING id
						`;
            if (deleted.length === 0) return;
            for (const row of doomed) {
              const tx = row as Record<string, unknown>;
              yield* applyBalanceEffects(userId, {
                accountId: String(tx.account_id),
                type: tx.type as "expense" | "income" | "transfer",
                amount: Number(tx.amount),
                currency: String(tx.currency),
                toAccountId: tx.to_account_id ? String(tx.to_account_id) : null,
                direction: -1,
              });
            }
          }
          yield* sql`UPDATE budgets SET deleted_at = ${stamp}, updated_at = ${stamp} WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at IS NULL`;
          if (reassignTo) {
            yield* sql`
              UPDATE categories
              SET deleted_at = ${stamp}, updated_at = ${stamp}
              WHERE id = ${categoryId} AND user_id = ${userId} AND deleted_at IS NULL
            `;
          }
        }),
      )
      .pipe(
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

export const restoreCategory = (userId: UserId, categoryId: CategoryId) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    const rows = yield* sql`
			SELECT deleted_at FROM categories WHERE id = ${categoryId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "restoreCategory", message: String(e) })));
    if (rows.length === 0) {
      return yield* Effect.fail(new NotFoundError({ resource: "Category", id: categoryId }));
    }
    const stamp = rows[0]?.deleted_at;
    if (stamp == null) return { success: true };

    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const restoredCategory = yield* sql`
						UPDATE categories SET deleted_at = NULL, updated_at = NOW()
						WHERE id = ${categoryId} AND user_id = ${userId} AND deleted_at = ${stamp}
						RETURNING id
					`;
          if (restoredCategory.length === 0) return;
          const restored = yield* sql`
						UPDATE transactions SET deleted_at = NULL, updated_at = NOW()
						WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at = ${stamp}
							AND EXISTS (
								SELECT 1 FROM accounts
								WHERE accounts.id = transactions.account_id AND accounts.deleted_at IS NULL
							)
							AND (
								transactions.to_account_id IS NULL
								OR EXISTS (
									SELECT 1 FROM accounts
									WHERE accounts.id = transactions.to_account_id AND accounts.deleted_at IS NULL
								)
							)
						RETURNING *
					`;
          yield* sql`
						UPDATE transactions
						SET deleted_at = accounts.deleted_at, updated_at = NOW()
						FROM accounts
						WHERE transactions.user_id = ${userId}
							AND transactions.category_id = ${categoryId}
							AND transactions.deleted_at = ${stamp}
							AND accounts.id = transactions.account_id
							AND accounts.deleted_at IS NOT NULL
					`;
          yield* sql`
						UPDATE subscriptions SET deleted_at = NULL, updated_at = NOW()
						WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at = ${stamp}
					`;
          yield* sql`
						UPDATE quick_add_templates SET deleted_at = NULL, updated_at = NOW()
						WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at = ${stamp}
					`;
          yield* sql`
						UPDATE budgets SET deleted_at = NULL, updated_at = NOW()
						WHERE user_id = ${userId} AND category_id = ${categoryId} AND deleted_at = ${stamp}
							AND NOT EXISTS (
								SELECT 1 FROM budgets live
								WHERE live.user_id = ${userId}
									AND live.deleted_at IS NULL
									AND live.category_id IS NOT DISTINCT FROM budgets.category_id
							)
					`;
          for (const row of restored) {
            const tx = row as Record<string, unknown>;
            yield* applyBalanceEffects(userId, {
              accountId: String(tx.account_id),
              type: tx.type as "expense" | "income" | "transfer",
              amount: Number(tx.amount),
              currency: String(tx.currency),
              toAccountId: tx.to_account_id ? String(tx.to_account_id) : null,
              direction: 1,
            });
          }
        }),
      )
      .pipe(Effect.mapError((e) => new DatabaseError({ operation: "restoreCategory", message: String(e) })));

    return { success: true };
  });

export const reorderCategories = (userId: UserId, ids: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          for (const [index, id] of ids.entries()) {
            yield* sql`UPDATE categories SET sort_order = ${index} WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL`;
          }
        }),
      )
      .pipe(Effect.mapError((e) => new DatabaseError({ operation: "reorderCategories", message: String(e) })));
    return yield* listCategories(userId);
  });

export const getCategoriesByType = (userId: UserId, type: "expense" | "income") =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient;
    yield* seedDefaultCategories(userId);
    const rows = yield* sql`
			SELECT * FROM categories
			WHERE user_id = ${userId} AND type = ${type} AND deleted_at IS NULL
			ORDER BY sort_order ASC, is_default DESC, name ASC
		`.pipe(
      Effect.mapError(
        (e) => new DatabaseError({ operation: "getCategoriesByType", message: String(e) }),
      ),
    );

    return rows.map(mapRow);
  });
