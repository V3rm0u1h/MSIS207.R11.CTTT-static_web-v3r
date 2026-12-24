import { Router, type RequestHandler } from 'express';
import { buildSeason } from '../../src/domain/season';
import { ResultInputSchema, type League } from '../../src/types/match';
import { HttpError } from '../httpError';
import { requireUser } from '../middleware/auth';
import { Match, toMatchDto } from '../models/Match';
import { MATCH_CHANNEL, MATCH_RESULT, type Broadcaster, type Logger } from '../types';

export interface LeagueDeps {
  verifyFirebaseToken: RequestHandler;
  broadcaster: Broadcaster | null;
  log: Logger;
}

/** Inserts the fictional demo season once (idempotent). */
export async function seedSeason(): Promise<number> {
  if ((await Match.estimatedDocumentCount()) > 0) return 0;
  const { matches } = buildSeason();
  await Match.insertMany(matches.map((m) => ({ ...m, kickoff: new Date(m.kickoff) })));
  return matches.length;
}

export function createLeagueRouter({ verifyFirebaseToken, broadcaster, log }: LeagueDeps): Router {
  const router = Router();
  const season = buildSeason();

  router.get('/api/v2/league', async (_req, res) => {
    const matches = await Match.find().sort({ kickoff: 1, _id: 1 }).lean();
    const body: League = {
      season: season.season,
      focusTeamId: season.focusTeamId,
      relegationSlots: season.relegationSlots,
      teams: season.teams,
      matches: matches.map(toMatchDto),
    };
    res.json(body);
  });

  router.post('/api/v2/matches/:id/result', verifyFirebaseToken, async (req, res) => {
    const user = requireUser(req);
    if (!user.matchOfficial) throw new HttpError(403, 'Only match officials can publish results');
    const input = ResultInputSchema.parse(req.body);
    const scored = input.homeGoals !== null && input.awayGoals !== null;
    if ((input.status === 'finished' || input.status === 'live') && !scored) throw new HttpError(400, `A ${input.status} match needs both scores`);
    if (input.status === 'postponed' && (input.homeGoals !== null || input.awayGoals !== null)) {
      throw new HttpError(400, 'A postponed match has no score');
    }
    const id = String(req.params['id']);
    const updated = await Match.findByIdAndUpdate(id, { $set: input, $inc: { rev: 1 } }, { new: true, runValidators: true }).lean();
    if (!updated) throw new HttpError(404, 'Match not found');
    const dto = toMatchDto(updated);
    await broadcaster?.trigger(MATCH_CHANNEL, MATCH_RESULT, dto).catch((err: unknown) => {
      log.error(`pusher trigger failed: ${err instanceof Error ? err.message : String(err)}`);
    });
    res.json(dto);
  });
  return router;
}
