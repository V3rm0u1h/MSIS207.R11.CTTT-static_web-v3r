import { useId, useState } from "react";
import { CASE, CASE_STORIES, SOURCE_DISCREPANCIES, type CaseStory } from "../data/caseStories";

export interface StoryProps {
    story: CaseStory;
    index: number;
    expanded: boolean;
    panelId: string;
    onSelect: (id: string) => void;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function initials(title: string): string {
    return title
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? "")
        .join("");
}

/** One story bubble: a disclosure button controlling the shared story panel. */
export function Story({ story, index, expanded, panelId, onSelect }: StoryProps) {
    return (
        <li>
            <button
                type="button"
                className="story"
                aria-expanded={expanded}
                aria-controls={panelId}
                data-index={index}
                onClick={() => onSelect(story.id)}
            >
                {/* Accessible name = visible title + date (WCAG 2.5.3 label in name). */}
                <span className="story-ring" aria-hidden="true">{initials(story.title)}</span>
                <span className="story-title">{story.title}</span>
                <span className="visually-hidden">, {story.dateLabel ?? dayFormat.format(new Date(story.date))}</span>
            </button>
        </li>
    );
}

export interface StoriesStripProps {
    stories?: readonly CaseStory[];
}

export function StoriesStrip({ stories = CASE_STORIES }: StoriesStripProps) {
    const panelId = useId();
    const [selected, setSelected] = useState<string | null>(null);
    const current = stories.find((s) => s.id === selected) ?? null;

    return (
        <section className="stories" aria-labelledby={`${panelId}-heading`}>
            <h2 id={`${panelId}-heading`}>
                Case timeline · {CASE.event}
            </h2>
            <ol className="stories-strip" aria-label="Case stories">
                {stories.map((story, index) => (
                    <Story
                        key={story.id}
                        story={story}
                        index={index}
                        expanded={story.id === selected}
                        panelId={panelId}
                        onSelect={(id) => setSelected((prev) => (prev === id ? null : id))}
                    />
                ))}
            </ol>
            <article id={panelId} className="story-panel" hidden={!current} aria-labelledby={current ? `${panelId}-title` : undefined}>
                {current ? (
                    <>
                        <h3 id={`${panelId}-title`}>{current.title}</h3>
                        <p>
                            <time dateTime={current.date}>{current.dateLabel ?? dayFormat.format(new Date(current.date)) + " 2026"}</time>
                        </p>
                        <p>{current.summary}</p>
                        <h4>Sources</h4>
                        <ul>
                            {current.sources.map((source) => (
                                <li key={source.url}>
                                    <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>
                                </li>
                            ))}
                        </ul>
                    </>
                ) : null}
            </article>
            <details className="discrepancies">
                <summary>Where sources disagree</summary>
                <ul>
                    {SOURCE_DISCREPANCIES.map((note) => (
                        <li key={note}>{note}</li>
                    ))}
                </ul>
            </details>
        </section>
    );
}
