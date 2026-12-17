import { NavLink, Outlet } from "react-router";
import { assertGallery } from "../data/photos.js";

const linkClass = ({ isActive }) => (isActive ? "active-link" : "link");

/**
 * Shared frame for every /gallery route: album navigation built from the
 * single gallery source, and the album grid in <Outlet />.
 */
export default function PhotoGalleryLayout({ gallery }) {
    const { albums } = assertGallery(gallery);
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
            <Outlet />
        </section>
    );
}
