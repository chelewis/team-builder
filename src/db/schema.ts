import { sql } from 'drizzle-orm';
import {
  boolean, check, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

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
