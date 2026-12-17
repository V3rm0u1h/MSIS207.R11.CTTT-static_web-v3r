import { assertPhoto } from "../data/photos.js";

/**
 * Dialog body for one photo: title, full image with its alt text, credit and
 * a native close button (<form method="dialog"> closes the dialog without
 * any JavaScript; the dialog's close event then syncs the URL).
 */
export default function PhotoViewer({ photo, albumTitle }) {
    const shown = assertPhoto(photo, new Set([photo?.albumId]));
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
                <figcaption>
                    {shown.alt} <span className="viewer__credit">Album: {albumTitle} · Photo: {shown.credit}</span>
                </figcaption>
            </figure>
        </article>
    );
}
