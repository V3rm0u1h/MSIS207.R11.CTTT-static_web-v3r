import { Link, useParams } from "react-router";
import { assertGallery } from "../data/photos.js";
import PhotoThumb from "../components/PhotoThumb.jsx";

/**
 * /gallery (all photos) and /gallery/:albumId. An unknown album id shows a
 * 404 alert inside the layout; the id itself is never echoed (Rule 3).
 */
export default function AlbumGrid({ gallery }) {
    const { albums, photos } = assertGallery(gallery);
    const { albumId } = useParams();
    const album = albumId === undefined ? null : albums.find((a) => a.id === albumId);

    if (album === undefined) {
        return (
            <section className="not-found" aria-labelledby="album-404">
                <h2 id="album-404">Album not found</h2>
                <p role="alert">404: This album does not exist.</p>
                <Link to="/gallery">Back to all photos</Link>
            </section>
        );
    }

    const shown = album ? photos.filter((p) => p.albumId === album.id) : photos;
    const heading = album ? album.title : "All photos";
    return (
        <section className="album" aria-labelledby="album-heading">
            {/* tabIndex -1: focus target when the closed photo has no tile here. */}
            <h2 id="album-heading" tabIndex={-1}>
                {heading} <span className="album__count">({shown.length} photos)</span>
            </h2>
            <ul className="photo-grid">
                {shown.map((photo) => (
                    <li key={photo.id}>
                        <PhotoThumb photo={photo} />
                    </li>
                ))}
            </ul>
        </section>
    );
}
