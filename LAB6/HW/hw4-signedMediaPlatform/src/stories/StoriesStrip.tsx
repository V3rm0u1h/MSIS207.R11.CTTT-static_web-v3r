import { useEffect, useId, useRef, useState } from "react";
import { CASE, CASE_STORIES, SOURCE_DISCREPANCIES, type CaseStory } from "../data/caseStories";

export interface StoryProps {
    story: CaseStory;
    index: number;
    current: boolean;
    slidesId: string;
    onSelect: (index: number) => void;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function initials(title: string): string {
    return title
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? "")
        .join("");
}

function dateText(story: CaseStory): string {
    return story.dateLabel ?? dayFormat.format(new Date(story.date)) + " 2026";
}

/** One story bubble: picks its slide in the carousel. */
export function Story({ story, index, current, slidesId, onSelect }: StoryProps) {
    return (
        <li>
            <button
                type="button"
                className="story"
                aria-controls={slidesId}
                aria-current={current ? "true" : undefined}
                data-index={index}
                onClick={() => onSelect(index)}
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

/**
 * Incident Stories carousel (WAI-ARIA APG carousel pattern, basic variant).
 * - The carousel is a labelled region with aria-roledescription="carousel".
 * - Each slide is an <article aria-roledescription="slide"> named "n of m: title".
 * - Previous/Next buttons wrap around, and so do the story bubbles that pick a slide.
 * - There is no auto-rotation, so no pause control is needed (WCAG 2.2.2), and
 *   the slide container is aria-live="polite": changing slide announces it.
 * Every slide is mounted in data order; only the current one is shown.
 */
export function StoriesStrip({ stories = CASE_STORIES }: StoriesStripProps) {
    const id = useId();
    const slidesId = `${id}-slides`;
    const [index, setIndex] = useState(0);
    const stripRef = useRef<HTMLOListElement>(null);
    const moved = useRef(false);
    const total = stories.length;

    useEffect(() => {
        if (!moved.current) return; // do not scroll the page on first render
        const bubble = stripRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
        if (bubble && typeof bubble.scrollIntoView === "function") bubble.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [index]);

    if (total === 0) return null;

    function go(next: number) {
        moved.current = true;
        setIndex(((next % total) + total) % total);
    }

    return (
        <section className="stories" aria-roledescription="carousel" aria-labelledby={`${id}-heading`}>
            <h2 id={`${id}-heading`}>Incident stories · {CASE.event}</h2>
            <ol ref={stripRef} className="stories-strip" aria-label="Case stories">
                {stories.map((story, i) => (
                    <Story key={story.id} story={story} index={i} current={i === index} slidesId={slidesId} onSelect={go} />
                ))}
            </ol>
            <p className="carousel-controls">
                <button type="button" aria-controls={slidesId} onClick={() => go(index - 1)}>
                    <span aria-hidden="true">‹</span> Previous story
                </button>
                <span className="carousel-position">
                    {index + 1} of {total}
                </span>
                <button type="button" aria-controls={slidesId} onClick={() => go(index + 1)}>
                    Next story <span aria-hidden="true">›</span>
                </button>
            </p>
            <section id={slidesId} className="story-slides" aria-live="polite">
                {stories.map((story, i) => (
                    <article
                        key={story.id}
                        className="story-panel"
                        aria-roledescription="slide"
                        aria-label={`${i + 1} of ${total}: ${story.title}`}
                        hidden={i !== index}
                    >
                        <h3>{story.title}</h3>
                        <p>
                            <time dateTime={story.date}>{dateText(story)}</time>
                        </p>
                        <p>{story.summary}</p>
                        <h4>Sources</h4>
                        <ul>
                            {story.sources.map((source) => (
                                <li key={source.url}>
                                    <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>
                                </li>
                            ))}
                        </ul>
                    </article>
                ))}
            </section>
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
