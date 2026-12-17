/**
 * One grid tile. width/height reserve the box before the image loads (no
 * layout shift); loading="lazy" keeps off-screen tiles from downloading.
 */
export default function PhotoThumb({ photo }) {
    if (photo === null || typeof photo !== "object" || typeof photo.id !== "string") {
        throw new TypeError("PhotoThumb needs a photo record");
    }
    return (
        <figure className="thumb" data-photo-id={photo.id}>
            <img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" />
            <figcaption>{photo.title}</figcaption>
        </figure>
    );
}
