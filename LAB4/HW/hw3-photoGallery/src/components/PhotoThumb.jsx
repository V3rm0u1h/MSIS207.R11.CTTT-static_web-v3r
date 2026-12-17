import { Link, useLocation } from "react-router";

/**
 * One grid tile: a real link to ?photoId=<id> (so it also works with
 * "open in new tab" and shows its target URL). Other query parameters are
 * kept. state.openedFromGrid tells the layout that closing may simply go
 * back one history entry. width/height reserve the box (no layout shift).
 */
export default function PhotoThumb({ photo }) {
    if (photo === null || typeof photo !== "object" || typeof photo.id !== "string") {
        throw new TypeError("PhotoThumb needs a photo record");
    }
    const location = useLocation();
    const params = new URLSearchParams(location.search);
    params.set("photoId", photo.id);

    return (
        <figure className="thumb" data-photo-id={photo.id}>
            <Link
                to={{ pathname: location.pathname, search: `?${params}` }}
                state={{ openedFromGrid: true }}
                className="thumb__link"
                data-photo-link={photo.id}
                aria-haspopup="dialog"
            >
                <img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" />
            </Link>
            <figcaption>{photo.title}</figcaption>
        </figure>
    );
}
