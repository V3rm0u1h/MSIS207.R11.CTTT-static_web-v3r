import { memo, useEffect, useId, useRef } from "react";
import { toSafeUrl } from "../utils/safeUrl";
import { useMediaFlag } from "../hooks/useMediaFlag";
import { useEndorsement } from "../hooks/useEndorsement";
import { HandHeart, LoaderCircle, Pause, Play, Volume2, VolumeX } from "lucide-react";
import styles from "./ReelCard.module.css";

const asText = (value) => (typeof value === "string" ? value.trim() : "");
const PLAY_EVENTS = ["play", "pause", "emptied"];
const VOLUME_EVENTS = ["volumechange"];

// One full-viewport reel. Plays only while >= 75% visible, so at most one
// reel plays at a time; everything offscreen is paused.
function ReelCard({ clip, index, total }) {
    const captionId = useId();
    const containerRef = useRef(null);
    const videoRef = useRef(null);

    const src = toSafeUrl(clip?.media_url);
    const title = asText(clip?.title) || "Untitled clip";
    const description = asText(clip?.description);
    const source = asText(clip?.source);
    const position = `Reel ${index + 1} of ${total}`;

    // Derived from the element itself, not mirrored into useState.
    const paused = useMediaFlag(videoRef, "paused", PLAY_EVENTS);
    const muted = useMediaFlag(videoRef, "muted", VOLUME_EVENTS);

    // Count shown is always the server's value; nothing is incremented locally.
    const { count, pending, error, endorse } = useEndorsement(clip.clip_id, clip.endorsements);
    const countLabel = `${count} ${count === 1 ? "endorsement" : "endorsements"}`;

    // One observer per card, created once and disconnected on unmount.
    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                // Autoplay can be refused (policy, decode, network): swallow the
                // rejection so it never surfaces as an unhandled promise.
                videoRef.current?.play().catch(() => {});
            } else {
                videoRef.current?.pause();
            }
        }, { threshold: 0.75 });

        if (containerRef.current)
            observer.observe(containerRef.current);

        return () => observer.disconnect();
    }, []);

    const togglePlayback = () => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    };

    const toggleMute = () => {
        const video = videoRef.current;
        if (video) video.muted = !video.muted;
    };

    return (
        <article
            ref={containerRef}
            className="reel-card"
            aria-labelledby={`${captionId}-title`}
            aria-describedby={description ? `${captionId}-desc` : undefined}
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
                    aria-labelledby={`${captionId}-title`}
                />
            ) : (
                <p className="reel-card__unavailable">Media unavailable for this clip.</p>
            )}

            {/* Native CSS keyframe ticker; purely decorative, so hidden from AT. */}
            <p className="reel-ticker" aria-hidden="true">
                <span className="reel-ticker__track">
                    <span>#JusticeForHimassTanVuu · {position} · {title} · </span>
                    <span>#JusticeForHimassTanVuu · {position} · {title} · </span>
                </span>
            </p>

            <header className="reel-card__caption">
                <p className="reel-card__position">{position}</p>
                <h2 id={`${captionId}-title`} className="reel-card__title">{title}</h2>
                {description && <p id={`${captionId}-desc`}>{description}</p>}
                {source && <p className="reel-card__source">Source: {source}</p>}
            </header>

            <menu className={styles.controls} aria-label={`Actions for ${title}`}>
                <li className={styles.endorseItem}>
                    <button
                        type="button"
                        className={`${styles.button} ${styles.endorse}`}
                        onClick={endorse}
                        aria-disabled={pending}
                        aria-busy={pending}
                        aria-label={`Endorse ${title}`}
                        aria-describedby={`${captionId}-count`}
                    >
                        {pending ? <LoaderCircle className={styles.spin} size={22} aria-hidden="true" /> : <HandHeart size={22} aria-hidden="true" />}
                    </button>
                    <output id={`${captionId}-count`} className={styles.count} aria-live="polite">
                        <span aria-hidden="true">{count}</span>
                        <span className="visually-hidden">{countLabel}</span>
                    </output>
                </li>
                {src && (
                    <li>
                        <button
                            type="button"
                            className={styles.button}
                            onClick={togglePlayback}
                            aria-label={paused ? `Play ${title}` : `Pause ${title}`}
                        >
                            {paused ? <Play size={22} aria-hidden="true" /> : <Pause size={22} aria-hidden="true" />}
                        </button>
                    </li>
                )}
                {src && (
                    <li>
                        <button
                            type="button"
                            className={styles.button}
                            onClick={toggleMute}
                            aria-label={`Mute ${title}`}
                            aria-pressed={muted}
                        >
                            {muted ? <VolumeX size={22} aria-hidden="true" /> : <Volume2 size={22} aria-hidden="true" />}
                        </button>
                    </li>
                )}
            </menu>
            {error && (
                <p className="reel-card__error" role="alert">{error}</p>
            )}
        </article>
    );
}

export default memo(ReelCard);
