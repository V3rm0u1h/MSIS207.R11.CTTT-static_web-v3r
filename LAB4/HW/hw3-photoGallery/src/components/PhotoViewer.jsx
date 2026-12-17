import { assertPhoto } from "../data/photos.js";

/**
 * Dialog body for one photo: title, full image with its alt text, credit,
 * previous / next within the album, and a native close button
 * (<form method="dialog"> closes the dialog without JavaScript; the dialog's
 * close event then syncs the URL).
 *
 * Prev / Next wrap around instead of being disabled at the ends, so the
 * focused button never becomes disabled under the keyboard user (focus would
 * otherwise drop to <body>). They are disabled only in a one-photo album,
 * where they could never be used. The position is announced politely.
 */
export default function PhotoViewer({ photo, albumTitle, position, onPrev, onNext }) {
    const shown = assertPhoto(photo, new Set([photo?.albumId]));
    if (!Number.isInteger(position?.index) || !Number.isInteger(position?.total) || position.total < 1) {
        throw new TypeError("PhotoViewer needs { index, total } integers");
    }
    if (typeof onPrev !== "function" || typeof onNext !== "function") {
        throw new TypeError("PhotoViewer needs onPrev and onNext functions");
    }
    return (
        <article className="viewer" aria-labelledby="photo-dialog-title">
            <header className="viewer__header">
                <h2 id="photo-dialog-title">{shown.title}</h2>
                <form method="dialog">
                    <button type="submit" value="close" className="viewer__close">
                        Close<span aria-hidden="true"> ✕</span>
                    </button>
                </form>
            </header>
            <figure className="viewer__figure">
                <img src={shown.src} alt={shown.alt} width={shown.width} height={shown.height} />
                {/* The description lives in alt only: repeating it here would make
                    screen readers announce it twice. */}
                <figcaption className="viewer__credit">
                    Album: {albumTitle} · Photo: {shown.credit}
                </figcaption>
            </figure>
            <footer className="viewer__nav">
                <button type="button" onClick={onPrev} aria-label={`Previous photo in ${albumTitle}`} disabled={position.total < 2}>
                    <span aria-hidden="true">← </span>Prev
                </button>
                <p role="status" className="viewer__position">
                    Photo {position.index + 1} of {position.total} in {albumTitle}
                </p>
                <button type="button" onClick={onNext} aria-label={`Next photo in ${albumTitle}`} disabled={position.total < 2}>
                    Next<span aria-hidden="true"> →</span>
                </button>
            </footer>
        </article>
    );
}
