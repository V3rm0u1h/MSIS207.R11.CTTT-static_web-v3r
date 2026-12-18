/**
 * Case stories for the StoriesStrip, copied from the sourced case timeline in
 * LAB5/HW/hw1-telemetryReels/server/src/data/caseTimeline.js (LAB5 unchanged).
 * Every entry states only what its cited sources report; disagreements
 * between sources are listed, not resolved.
 */
export interface StorySource {
    label: string;
    url: string;
}

export interface CaseStory {
    id: string;
    date: string;
    dateLabel?: string;
    title: string;
    summary: string;
    sources: readonly StorySource[];
}

const INVEN_DATALAB: StorySource = {
    label: "Inven Global (19 Sep 2026): Stream sniping allegations proven true",
    url: "https://www.invenglobal.com/datalab/articles/26248/stream-sniping-allegations-proven-true-krafton-belatedly-identifies-region-and-players-involved"
};
const INVEN_RULING: StorySource = {
    label: "Inven Global (23 Sep 2026): KRAFTON permanently bans 2 stream sniping players",
    url: "https://www.invenglobal.com/articles/26456/krafton-permanently-bans-2-stream-sniping-players-officially-apologizes-to-soopi"
};
const INVEN_TEAMS: StorySource = {
    label: "Inven Global (23 Sep 2026): Teams of 'Himass' and 'TanVuu' object to permanent PUBG bans",
    url: "https://www.invenglobal.com/articles/26457/teams-of-himass-and-tanvuu-object-to-permanent-pubg-bans"
};
const KHAN: StorySource = {
    label: "Sports Kyunghyang (24 Sep 2026): Krafton imposes permanent sanctions on Vietnamese players",
    url: "https://sports.khan.co.kr/en/article/202609241017007"
};

export const CASE = {
    event: "PUBG Asia Stars 2026",
    publisher: "KRAFTON",
    banDate: "2026-09-23",
    players: [
        { tag: "Himass", region: "VIE", team: "Anyone's Legend" },
        { tag: "TanVuu", region: "VIE", team: "GAM x TE" }
    ]
} as const;

export const CASE_STORIES: readonly CaseStory[] = [
    {
        id: "day-1",
        date: "2026-09-17",
        title: "Day 1",
        summary: "The stream-sniping controversy began after the Day 1 matches of the six-region, three-day showmatch event.",
        sources: [INVEN_DATALAB]
    },
    {
        id: "first-notice",
        date: "2026-09-18",
        dateLabel: "17–19 Sep 2026 (exact date not reported)",
        title: "First notice",
        summary: 'KRAFTON announced a "roster adjustment for certain region players (2 players)" without naming them, and from Day 2 added a stream delay on major broadcasts, re-issued guidelines and stronger monitoring.',
        sources: [INVEN_DATALAB]
    },
    {
        id: "player-apologies",
        date: "2026-09-18",
        dateLabel: "17–19 Sep 2026 (exact date not reported)",
        title: "Apologies",
        summary: "Both players said they had a live viewer chat open on a second monitor and received some outside game information from it, and that they had believed this was not prohibited.",
        sources: [INVEN_DATALAB]
    },
    {
        id: "second-notice",
        date: "2026-09-19",
        title: "Players named",
        summary: "A second KRAFTON notice named VIE region participants HIMASS and TANVUU and excluded them from the remaining matches, adding that this did not mean the matter was concluded.",
        sources: [INVEN_DATALAB]
    },
    {
        id: "ruling",
        date: "2026-09-23",
        title: "Permanent ban",
        summary: "After reviewing official broadcasts, participant videos, in-game data and replays, KRAFTON said it confirmed stream sniping and use of external information. Both game accounts were permanently banned and eligibility for all official tournaments, including PGC, PGS and PNC, was permanently suspended. The players may appeal through established procedures.",
        sources: [INVEN_RULING, KHAN]
    },
    {
        id: "operator-apology",
        date: "2026-09-23",
        title: "KRAFTON apology",
        summary: "KRAFTON admitted operational responsibility for the confusion, apologised to the affected Korean streamer (Soopi), and said an internal review of event management was under way.",
        sources: [INVEN_RULING, KHAN]
    },
    {
        id: "team-responses",
        date: "2026-09-23",
        title: "Team responses",
        summary: "GAM x TE did not deny that TanVuu opened his personal stream chat but called a permanent ban excessive and asked for a fair appeal process with clear criteria. Anyone's Legend said it was reviewing the decision and would support an appeal through official procedures.",
        sources: [INVEN_TEAMS]
    }
];

export const SOURCE_DISCREPANCIES: readonly string[] = [
    "TanVuu's team is given as 'The Expendables' in one Inven article and as GAM x TE in another.",
    "Inven and Sports Kyunghyang cite different KRAFTON policy clauses for the sanction.",
    "The streamer's name is spelled 'Soopi', 'KOR_SOOPI' and 'Supi' across sources.",
    "Both English articles are AI-assisted translations from Korean, so exact wording may differ from the originals."
];
