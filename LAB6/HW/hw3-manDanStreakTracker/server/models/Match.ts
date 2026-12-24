import { Schema, model } from 'mongoose';
import { MATCH_STATUSES, type Match as MatchDto } from '../../src/types/match';

const MatchSchema = new Schema(
  {
    _id: { type: String, required: true },
    matchday: { type: Number, required: true, min: 1, max: 38 },
    kickoff: { type: Date, required: true },
    homeId: { type: String, required: true },
    awayId: { type: String, required: true },
    status: { type: String, required: true, enum: MATCH_STATUSES },
    homeGoals: { type: Number, default: null, min: 0 },
    awayGoals: { type: Number, default: null, min: 0 },
    rev: { type: Number, required: true, default: 0 },
  },
  { versionKey: false },
);
MatchSchema.index({ kickoff: 1, _id: 1 });
export const Match = model('Match', MatchSchema);

interface MatchRecord {
  _id: string;
  matchday: number;
  kickoff: Date;
  homeId: string;
  awayId: string;
  status: string;
  homeGoals?: number | null;
  awayGoals?: number | null;
  rev: number;
}

/** Wire shape (the same object the client parses with MatchSchema). */
export function toMatchDto(doc: MatchRecord): MatchDto {
  return {
    _id: doc._id,
    matchday: doc.matchday,
    kickoff: doc.kickoff.toISOString(),
    homeId: doc.homeId,
    awayId: doc.awayId,
    status: doc.status as MatchDto['status'],
    homeGoals: doc.homeGoals ?? null,
    awayGoals: doc.awayGoals ?? null,
    rev: doc.rev,
  };
}
