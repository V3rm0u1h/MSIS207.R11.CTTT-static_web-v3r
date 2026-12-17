import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import PhotoViewer from "../components/PhotoViewer.jsx";
import { assertGallery, findPhoto } from "../data/photos.js";

const linkClass = ({ isActive }) => (isActive ? "active-link" : "link");

/**
 * Homework 3 contract (slide 30): the URL is the single source of truth for
 * the modal.
 *   1. useSearchParams() — URL query string synchronisation
 *   2. selectedPhotoId = searchParams.get("photoId") — modal state derived
 *      from the URL, never copied into useState
 *   3. a ref to the native HTML5 <dialog>
 *   4. an effect that calls showModal() / close() to match the URL
 *   5. the dialog's close event (Esc, the Close button) syncs back to the URL
 *
 * Deep links (/gallery?photoId=trophy-lift) open the photo directly, and the
 * browser Back button closes it, because opening from the grid pushes one
 * history entry.
 *
 * WCAG 2.2 AA focus management:
 *  - open: showModal() makes the page inert (focus is trapped natively) and
 *    focus is moved to the Close button explicitly, so it does not depend on
 *    each browser's default dialog focusing rules (2.4.3);
 *  - close (Esc, Close, Back): focus returns to the thumbnail of the photo
 *    that was showing — after Prev/Next that is not the tile originally
 *    clicked, and after a deep link nothing was clicked at all — or to the
 *    album heading if that tile is not on screen (2.4.3, never <body>);
 *  - Prev/Next and ←/→ replace the URL (no history spam) and keep the
 *    "opened from grid" state, so one Back still closes the dialog.
 */

/**
 * Focus the grid tile of `photoId`, else the album heading, else the gallery
 * title (the 404 album page has neither tiles nor an album heading).
 */
function restoreFocus(photoId) {
    const target = document.querySelector(`[data-photo-link="${CSS.escape(photoId)}"]`)
        ?? document.getElementById("album-heading")
        ?? document.getElementById("gallery-title");
    target?.focus();
}
export default function PhotoGalleryLayout({ gallery }) {
    const { albums, photos } = assertGallery(gallery);
    const [searchParams, setSearchParams] = useSearchParams();
    const location = useLocation();
    const navigate = useNavigate();

    // 2. Modal state derived directly from URL
    const selectedPhotoId = searchParams.get("photoId");
    const photo = findPhoto(photos, selectedPhotoId);
    const albumTitle = photo ? albums.find((a) => a.id === photo.albumId).title : "";
    // Photos of the shown photo's album, for Prev / Next (derived, not stored).
    const albumPhotos = photo ? photos.filter((p) => p.albumId === photo.albumId) : [];
    const index = photo ? albumPhotos.indexOf(photo) : -1;

    // 3. HTML5 <dialog> ref binding
    const dialogRef = useRef(null);
    // Id of the photo the dialog last showed: where focus returns on close.
    const lastShownId = useRef(null);

    // 4. Open / close the native dialog to match the URL
    useEffect(() => {
        const dialog = dialogRef.current;
        if (photo) {
            lastShownId.current = photo.id;
            if (!dialog.open) {
                dialog.showModal();
                dialog.querySelector(".viewer__close")?.focus();
            }
            return;
        }
        if (dialog.open) dialog.close();
        if (lastShownId.current !== null) {
            restoreFocus(lastShownId.current);
            lastShownId.current = null;
        }
    }, [photo]);

    /** Show another photo in the open dialog: replace, keep history state. */
    function showPhoto(id) {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.set("photoId", id);
                return next;
            },
            { replace: true, state: location.state }
        );
    }
    const step = (delta) => showPhoto(albumPhotos[(index + delta + albumPhotos.length) % albumPhotos.length].id);

    function handleKeyDown(event) {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowLeft") step(-1);
        else if (event.key === "ArrowRight") step(1);
        else return;
        event.preventDefault();
    }

    // 5. Close handler syncing back to the URL. Only photoId is removed: the
    // contract's setSearchParams({}) would also wipe every other parameter.
    function handleClose() {
        if (!searchParams.has("photoId")) return; // URL already closed it
        if (location.state?.openedFromGrid) {
            navigate(-1); // undo the entry the thumbnail pushed: Back/Forward stay intuitive
            return;
        }
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.delete("photoId");
                return next;
            },
            { replace: true }
        );
    }

    const withoutPhoto = new URLSearchParams(searchParams);
    withoutPhoto.delete("photoId");

    return (
        <section className="gallery-frame" aria-labelledby="gallery-title">
            <header className="gallery-header">
                <h1 id="gallery-title" tabIndex={-1}>PUBG Vietnam Championship — Photo Gallery</h1>
                <p>Fictional coursework gallery. Illustrations are generated SVGs.</p>
            </header>
            <nav aria-label="Albums">
                <ul className="album-nav">
                    <li>
                        <NavLink to="/gallery" end className={linkClass}>All photos</NavLink>
                    </li>
                    {albums.map((album) => (
                        <li key={album.id}>
                            <NavLink to={`/gallery/${album.id}`} className={linkClass}>{album.title}</NavLink>
                        </li>
                    ))}
                </ul>
            </nav>
            {selectedPhotoId !== null && !photo && (
                <p className="photo-missing" role="alert">
                    That photo does not exist.{" "}
                    <Link to={{ pathname: location.pathname, search: withoutPhoto.size ? `?${withoutPhoto}` : "" }} replace>
                        Dismiss
                    </Link>
                </p>
            )}
            <Outlet />
            <dialog
                ref={dialogRef}
                className="photo-dialog"
                aria-labelledby="photo-dialog-title"
                onClose={handleClose}
                onKeyDown={photo ? handleKeyDown : undefined}
            >
                {photo && (
                    <PhotoViewer
                        photo={photo}
                        albumTitle={albumTitle}
                        position={{ index, total: albumPhotos.length }}
                        onPrev={() => step(-1)}
                        onNext={() => step(1)}
                    />
                )}
            </dialog>
        </section>
    );
}
