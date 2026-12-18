import { pgTable, text, jsonb, index } from 'drizzle-orm/pg-core';
import type { Observation, Prompt, Run } from '../lib/domain';

export const promptRows = pgTable('prompts', {
  id: text('id').primaryKey(),
  data: jsonb('data').$type<Prompt>().notNull(),
});
export const runRows = pgTable('measurement_runs', {
  id: text('id').primaryKey(),
  data: jsonb('data').$type<Run>().notNull(),
});
export const observationRows = pgTable(
  'observations',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => runRows.id),
    data: jsonb('data').$type<Observation>().notNull(),
  },
  (table) => [index('observations_run_idx').on(table.runId)],
);

export const accessRows = pgTable('team_access', {
  id: text('id').primaryKey(),
  data: jsonb('data').$type<import('../lib/access-store').Access>().notNull(),
});

export const profileRows = pgTable('project_profile', {
  id: text('id').primaryKey(),
  data: jsonb('data').$type<import('../lib/profile').Profile>().notNull(),
});
