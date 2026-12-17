import { memo, useEffect, useId, useRef } from "react";
import { toSafeUrl } from "../utils/safeUrl";
import { useMediaFlag } from "../hooks/useMediaFlag";
import { useEndorsement } from "../hooks/useEndorsement";
import { assertTelemetry, tickerText } from "../lib/telemetry";
import TelemetryHud from "./TelemetryHud";

const asText = (value) => (typeof value === "string" ? value.trim() : "");
const PLAY_EVENTS = ["play", "pause", "emptied"];
const VOLUME_EVENTS = ["volumechange"];
export const VISIBILITY_THRESHOLD = 0.75;

// Rule 2: a reel without a stable id or valid telemetry is a programming
// error upstream (the API client filters those out), so fail loudly.
function assertClip(clip) {
    if (clip === null || typeof clip !== "object" || typeof clip.clip_id !== "string" || clip.clip_id === "") {
        throw new TypeError("ReelCard needs a clip with a string clip_id");
    }
    return assertTelemetry(clip);
}

// One full-viewport handcam reel (slide 24 contract). It plays only while at
// least 75% visible, so at most one reel decodes at a time.
function ReelCard({ clip, index, total, onConfirmed }) {
    const telemetry = assertClip(clip);
    const baseId = useId();
    const titleId = `${baseId}-title`;
    const containerRef = useRef(null);
    const videoRef = useRef(null);

    const src = toSafeUrl(clip.videoUrl);
    const title = asText(clip.title) || "Untitled clip";
    const description = asText(clip.description);
    const source = asText(clip.source);
    const position = `Reel ${index + 1} of ${total}`;

    // Read from the <video> element itself, never mirrored into useState.
    const paused = useMediaFlag(videoRef, "paused", PLAY_EVENTS);
    const muted = useMediaFlag(videoRef, "muted", VOLUME_EVENTS);
    const isPlaying = !paused;

    // Count and signed state only ever come from the server.
    const { count, signed, pending, error, endorse } = useEndorsement(clip.clip_id, clip.endorsements, clip.signed, onConfirmed);
    const countLabel = `${count} ${count === 1 ? "signature" : "signatures"}`;

    // Viewport auto-play engine and observer lifecycle.
    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            const video = videoRef.current;
            if (!video) return;
            if (entry.isIntersecting) {
                // Trap the autoplay-policy rejection: fall back to muted.
                video.play().catch((err) => {
                    console.debug("Autoplay blocked", err);
                    video.muted = true;
                });
            } else {
                // Free the hardware decoder when out of the viewport.
                video.pause();
            }
        }, { threshold: VISIBILITY_THRESHOLD });

        if (containerRef.current) observer.observe(containerRef.current);
        // Explicit teardown prevents observer leaks.
        return () => observer.disconnect();
    }, []);

    const togglePlayback = () => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) video.play().catch(() => { video.muted = true; });
        else video.pause();
    };

    const toggleMute = () => {
        const video = videoRef.current;
        if (video) video.muted = !video.muted;
    };

    const ticker = `${clip.playerTag ?? ""} · ${tickerText(telemetry)} · #JusticeForHimassTanVuu`;

    return (
        <article
            ref={containerRef}
            className="reel-card"
            aria-labelledby={titleId}
            aria-describedby={description ? `${baseId}-desc` : undefined}
        >
            {src ? (
                <video
                    ref={videoRef}
                    className="reel-card__video"
                    src={src}
                    preload="metadata"
                    muted
                    loop
                    playsInline
                    aria-labelledby={titleId}
                />
            ) : (
                <p className="reel-card__unavailable">Media unavailable for this clip.</p>
            )}

            <TelemetryHud telemetry={telemetry} isDemo={clip.isDemo !== false} labelledBy={`${baseId}-hud`} />

            {/* GPU marquee (translate3d keyframes). Decorative: the HUD above
                already exposes the same numbers to assistive technology. */}
            <p className="reel-ticker" aria-hidden="true">
                <span className="ticker-track">
                    <span>{ticker} · </span>
                    <span>{ticker} · </span>
                </span>
            </p>

            <header className="reel-card__caption">
                <p className="reel-card__position">{position}</p>
                <h2 id={titleId} className="reel-card__title">{title}</h2>
                {description && <p id={`${baseId}-desc`}>{description}</p>}
                {source && <p className="reel-card__source">Source: {source}</p>}
            </header>

            <menu className="reel-controls" aria-label={`Actions for ${title}`}>
                <li className="reel-controls__endorse">
                    <button
                        type="button"
                        className="reel-controls__button reel-controls__button--endorse"
                        onClick={endorse}
                        aria-pressed={signed}
                        aria-busy={pending}
                        aria-label={signed ? `Appeal signed for ${title}` : `Sign appeal for ${title}`}
                        aria-describedby={`${baseId}-count`}
                    >
                        <span aria-hidden="true">{pending ? "…" : signed ? "✔" : "✊"}</span>
                    </button>
                    <output id={`${baseId}-count`} className="reel-controls__count" aria-live="polite">
                        <span aria-hidden="true">{count}</span>
                        <span className="visually-hidden">{countLabel}</span>
                    </output>
                </li>
                {src && (
                    <li>
                        <button
                            type="button"
                            className="reel-controls__button"
                            onClick={togglePlayback}
                            aria-pressed={isPlaying}
                            aria-label="Toggle reel playback"
                            aria-describedby={titleId}
                        >
                            <span aria-hidden="true">{isPlaying ? "❚❚" : "▶"}</span>
                        </button>
                    </li>
                )}
                {src && (
                    <li>
                        <button
                            type="button"
                            className="reel-controls__button"
                            onClick={toggleMute}
                            aria-pressed={muted}
                            aria-label="Mute reel"
                            aria-describedby={titleId}
                        >
                            <span aria-hidden="true">{muted ? "🔇" : "🔊"}</span>
                        </button>
                    </li>
                )}
            </menu>
            {error && <p className="reel-card__error" role="alert">{error}</p>}
        </article>
    );
}

export default memo(ReelCard);
