import { z } from 'zod';

/** Team id: a lowercase slug, used as a stable key and in URLs. */
export const TeamIdSchema = z.string().regex(/^[a-z0-9-]{2,40}$/, { error: 'team id must be a lowercase slug' });

export const TeamSchema = z.strictObject({
  id: TeamIdSchema,
  name: z.string().trim().min(1).max(60),
  short: z.string().regex(/^[A-Z]{3}$/, { error: 'short name is three capital letters' }),
});
export type Team = z.infer<typeof TeamSchema>;

export const MATCH_STATUSES = ['scheduled', 'live', 'finished', 'postponed', 'abandoned'] as const;
const Goals = z.number().int().min(0).max(99);

/**
 * A fixture and, once finished, its result. `rev` grows on every change, so a
 * delta that arrives late (or twice) can never overwrite a newer result.
 */
export const MatchSchema = z
  .object({
    _id: z.string().min(1),
    matchday: z.number().int().min(1).max(38),
    kickoff: z.iso.datetime({ offset: true }),
    homeId: TeamIdSchema,
    awayId: TeamIdSchema,
    status: z.enum(MATCH_STATUSES),
    homeGoals: Goals.nullable(),
    awayGoals: Goals.nullable(),
    rev: z.number().int().min(0),
  })
  .refine((m) => m.homeId !== m.awayId, { error: 'a team cannot play itself', path: ['awayId'] })
  .refine((m) => (m.status === 'finished' ? m.homeGoals !== null && m.awayGoals !== null : true), {
    error: 'a finished match needs both scores',
    path: ['homeGoals'],
  });
export type Match = z.infer<typeof MatchSchema>;

export const LeagueSchema = z.strictObject({
  season: z.string().min(1),
  focusTeamId: TeamIdSchema,
  relegationSlots: z.number().int().min(1).max(6),
  teams: z.array(TeamSchema).min(4),
  matches: z.array(MatchSchema),
});
export type League = z.infer<typeof LeagueSchema>;

/** Body of POST /api/v2/matches/:id/result. */
export const ResultInputSchema = z.strictObject({
  status: z.enum(['live', 'finished', 'postponed', 'abandoned']),
  homeGoals: Goals.nullable(),
  awayGoals: Goals.nullable(),
});
export type ResultInput = z.infer<typeof ResultInputSchema>;
