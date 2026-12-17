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
 */
export default function PhotoGalleryLayout({ gallery }) {
    const { albums, photos } = assertGallery(gallery);
    const [searchParams, setSearchParams] = useSearchParams();
    const location = useLocation();
    const navigate = useNavigate();

    // 2. Modal state derived directly from URL
    const selectedPhotoId = searchParams.get("photoId");
    const photo = findPhoto(photos, selectedPhotoId);
    const albumTitle = photo ? albums.find((a) => a.id === photo.albumId).title : "";

    // 3. HTML5 <dialog> ref binding
    const dialogRef = useRef(null);

    // 4. Open / close the native dialog to match the URL
    useEffect(() => {
        const dialog = dialogRef.current;
        if (photo && !dialog.open) dialog.showModal();
        else if (!photo && dialog.open) dialog.close();
    }, [photo]);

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
                <h1 id="gallery-title">PUBG Vietnam Championship — Photo Gallery</h1>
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
            <dialog ref={dialogRef} className="photo-dialog" aria-labelledby="photo-dialog-title" onClose={handleClose}>
                {photo && <PhotoViewer photo={photo} albumTitle={albumTitle} />}
            </dialog>
        </section>
    );
}
