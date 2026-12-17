import { Navigate } from "react-router";
import { gallery as defaultGallery } from "./data/photos.js";
import PhotoGalleryLayout from "./layouts/PhotoGalleryLayout.jsx";
import AlbumGrid from "./pages/AlbumGrid.jsx";

/**
 *   /                     → redirect to /gallery
 *   /gallery              → PhotoGalleryLayout
 *     index               → every photo
 *     :albumId            → one album (unknown id → 404 inside the layout)
 *   anything else         → redirect to /gallery
 */
export function createRoutes(gallery = defaultGallery) {
    return [
        { path: "/", element: <Navigate to="/gallery" replace /> },
        {
            path: "/gallery",
            element: <PhotoGalleryLayout gallery={gallery} />,
            children: [
                { index: true, element: <AlbumGrid gallery={gallery} /> },
                { path: ":albumId", element: <AlbumGrid gallery={gallery} /> }
            ]
        },
        { path: "*", element: <Navigate to="/gallery" replace /> }
    ];
}
