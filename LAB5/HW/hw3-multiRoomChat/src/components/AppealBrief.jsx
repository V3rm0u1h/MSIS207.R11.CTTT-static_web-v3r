// Evidence-verification brief for the Community Appeal Hub. Facts only as
// reported by the cited sources (same case file as LAB5 HW1).
const SOURCES = [
    ["Inven Global, 23 Sep 2026", "https://www.invenglobal.com/articles/26456/krafton-permanently-bans-2-stream-sniping-players-officially-apologizes-to-soopi"],
    ["Sports Kyunghyang, 24 Sep 2026", "https://sports.khan.co.kr/en/article/202609241017007"]
];

export default function AppealBrief() {
    return (
        <section className="brief" aria-labelledby="brief-heading">
            <h3 id="brief-heading">Case brief</h3>
            <p>
                On <time dateTime="2026-09-23">23 Sep 2026</time> KRAFTON permanently banned Himass and TanVuu after PUBG
                Asia Stars 2026, citing stream sniping and use of external information. They may appeal through official
                procedures.
            </p>
            <ul>
                {SOURCES.map(([label, href]) => (
                    <li key={href}>
                        <a href={href} target="_blank" rel="noopener noreferrer">
                            {label}<span className="visually-hidden"> (opens in a new tab)</span>
                        </a>
                    </li>
                ))}
            </ul>
            <p>Verify before you post: cite the source or the reel id for every claim.</p>
        </section>
    );
}
