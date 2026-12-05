/**
 * Runtime shapes of the meta and rest API responses: the gateway is outside Studio's control,
 * so every body is checked before use.
 * @module
 */
import { z } from 'zod';

/** One column of a table or view, as the meta service describes it. */
export const columnSchema = z.object({
  name: z.string(),
  type: z.string(),
  nullable: z.boolean(),
  default: z.string().nullable(),
  identity: z.boolean(),
  generated: z.boolean(),
});

/** A table or view of a schema, as the meta service describes it. */
export const tableSchema = z.object({
  name: z.string(),
  kind: z.enum(['table', 'view', 'materialized_view', 'foreign_table']),
  row_level_security: z.boolean(),
  estimated_rows: z.number().nullable(),
  primary_key: z.array(z.string()),
  columns: z.array(columnSchema),
});

/** Body of GET /meta/v1/schemas/{schema}/tables. */
export const tablesResponseSchema = z.object({ tables: z.array(tableSchema) });

/** Result of one statement run by the SQL editor. Values are text, as Postgres prints them. */
export const queryResultSchema = z.object({
  command: z.string(),
  columns: z.array(z.object({ name: z.string(), type: z.string() })),
  rows: z.array(z.array(z.string().nullable())),
  truncated: z.boolean(),
});

/** Body of a successful POST /meta/v1/query. */
export const queryResponseSchema = z.object({ results: z.array(queryResultSchema) });

/** Error body every Baseveo service sends; the SQL editor's errors add Postgres details. */
export const errorBodySchema = z.object({
  error: z.string(),
  message: z.string(),
  detail: z.string().optional(),
  hint: z.string().optional(),
  position: z.number().optional(),
});

/** Rows sent back by the rest service: JSON objects keyed by column name. */
export const rowsSchema = z.array(z.record(z.string(), z.unknown()));

/** A user account, as the auth service's admin API describes it. */
export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  created_at: z.string(),
});

/** Body of GET /auth/v1/admin/users. */
export const usersResponseSchema = z.object({ users: z.array(userSchema), total: z.number() });

/** A storage bucket. */
export const bucketSchema = z.object({
  id: z.string(),
  public: z.boolean(),
  created_at: z.string(),
});

/** A stored file, without its contents. */
export const storedObjectSchema = z.object({
  bucket: z.string(),
  name: z.string(),
  size: z.number(),
  content_type: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

/** A column of a table or view. */
export type Column = z.infer<typeof columnSchema>;
/** A table or view of a schema. */
export type Table = z.infer<typeof tableSchema>;
/** Result of one statement run by the SQL editor. */
export type QueryResult = z.infer<typeof queryResultSchema>;
/** A row read through the rest service. */
export type Row = Record<string, unknown>;
/** A user account. */
export type User = z.infer<typeof userSchema>;
/** One page of users with the number of users matched in all. */
export type UsersPage = z.infer<typeof usersResponseSchema>;
/** A storage bucket. */
export type Bucket = z.infer<typeof bucketSchema>;
/** A stored file, without its contents. */
export type StoredObject = z.infer<typeof storedObjectSchema>;
