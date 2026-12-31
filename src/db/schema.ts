import { sql } from 'drizzle-orm';
import {
  boolean, check, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import type { Analysis } from '../lib/analysis/schema';
import type { PublicPayload } from '../lib/share/redact';
import type { AnalysisInput } from '../lib/types';

const id = () => uuid('id').primaryKey().defaultRandom();
const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => time('created_at').notNull().defaultNow();

export const users = pgTable('users', {
  id: id(),
  isGuest: boolean('is_guest').notNull().default(true),
  email: text('email').unique(),
  createdAt: createdAt(),
});

/** Only a hash of the cookie's token is kept, so a database leak doesn't hand out sessions. */
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  expiresAt: time('expires_at').notNull(),
});

export const entities = pgTable(
  'entities',
  {
    id: id(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    isPrivatePerson: boolean('is_private_person').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: time('updated_at').notNull().defaultNow(),
    deletedAt: time('deleted_at'),
  },
  (t) => [
    index('entities_owner').on(t.ownerId),
    uniqueIndex('entities_owner_name').on(t.ownerId, sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`),
  ],
);

export const attributeType = pgEnum('attribute_type', ['text', 'number']);

export const attributes = pgTable(
  'attributes',
  {
    id: id(),
    entityId: uuid('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    type: attributeType('type').notNull(),
    textValue: text('text_value'),
    numberValue: doublePrecision('number_value'),
    unit: text('unit'),
    position: integer('position').notNull(),
  },
  (t) => [
    uniqueIndex('attributes_entity_key').on(t.entityId, sql`lower(${t.key})`),
    check(
      'attributes_value_matches_type',
      sql`(${t.type} = 'text' and ${t.textValue} is not null and ${t.numberValue} is null and ${t.unit} is null)
        or (${t.type} = 'number' and ${t.numberValue} is not null and ${t.textValue} is null)`,
    ),
  ],
);

export const teams = pgTable(
  'teams',
  {
    id: id(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Optional: the situation the team is analyzed in. */
    context: text('context'),
    createdAt: createdAt(),
    updatedAt: time('updated_at').notNull().defaultNow(),
    deletedAt: time('deleted_at'),
  },
  (t) => [index('teams_owner').on(t.ownerId)],
);

export const teamMembers = pgTable(
  'team_members',
  {
    teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    entityId: uuid('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.entityId] })],
);

export const analyses = pgTable(
  'analyses',
  {
    id: id(),
    teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    /** Keeps an old analysis readable after its entities change. */
    inputSnapshot: jsonb('input_snapshot').$type<AnalysisInput>().notNull(),
    inputHash: text('input_hash').notNull(),
    useGeneralKnowledge: boolean('use_general_knowledge').notNull(),
    result: jsonb('result').$type<Analysis>().notNull(),
    /** The model asked for, which saved results are matched on. */
    model: text('model').notNull(),
    servedModel: text('served_model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('analyses_team').on(t.teamId, t.createdAt), index('analyses_hash').on(t.inputHash)],
);

/**
 * One row per paid call, for the limits and the spending cap. A row is written
 * before the call with the most it could cost, then corrected afterwards.
 */
export const aiCalls = pgTable(
  'ai_calls',
  {
    id: id(),
    // Kept when a user is deleted, so that today's spending still adds up.
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind', { enum: ['analysis', 'resume'] }).notNull().default('analysis'),
    sessionHash: text('session_hash').notNull(),
    ipHash: text('ip_hash').notNull(),
    costUsd: doublePrecision('cost_usd').notNull(),
    /** False when the provider refused the request outright, so nothing was used. */
    counted: boolean('counted').notNull().default(true),
    pending: boolean('pending').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('ai_calls_created').on(t.createdAt)],
);

export const shares = pgTable(
  'shares',
  {
    slug: text('slug').primaryKey(),
    analysisId: uuid('analysis_id').notNull().references(() => analyses.id, { onDelete: 'cascade' }),
    /** Everything the public page may show. The page reads nothing else. */
    publicPayload: jsonb('public_payload').$type<PublicPayload>().notNull(),
    createdAt: createdAt(),
    revokedAt: time('revoked_at'),
  },
  (t) => [index('shares_analysis').on(t.analysisId)],
);
