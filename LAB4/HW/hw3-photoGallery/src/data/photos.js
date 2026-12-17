/**
 * Gallery data: KRAFTON x PUBG Vietnam Championship photo albums (fictional
 * coursework content; the "photos" are generated SVG illustrations in
 * public/photos, see scripts/generate-photos.mjs).
 *
 * Every record is validated at load (Rule 2). `id` is what ?photoId= carries.
 */

const ID = /^[a-z0-9-]{1,40}$/;

function assertText(value, name, max = 160) {
    if (typeof value !== "string" || value.trim() === "" || value.length > max) {
        throw new TypeError(`${name} must be a non-empty string (max ${max})`);
    }
    return value;
}

export function assertAlbum(album) {
    if (album === null || typeof album !== "object" || typeof album.id !== "string" || !ID.test(album.id)) {
        throw new TypeError("An album needs a valid id");
    }
    return Object.freeze({ id: album.id, title: assertText(album.title, "album.title", 60) });
}

export function assertPhoto(photo, albumIds) {
    if (photo === null || typeof photo !== "object" || Array.isArray(photo)) {
        throw new TypeError("A photo must be a plain object");
    }
    if (typeof photo.id !== "string" || !ID.test(photo.id)) throw new TypeError(`Invalid photo id: ${String(photo.id)}`);
    if (!albumIds.has(photo.albumId)) throw new TypeError(`Unknown album for ${photo.id}: ${String(photo.albumId)}`);
    for (const key of ["width", "height"]) {
        if (!Number.isInteger(photo[key]) || photo[key] <= 0) throw new TypeError(`${photo.id}: ${key} must be a positive integer`);
    }
    if (typeof photo.src !== "string" || !/^\/photos\/[a-z0-9-]+\.svg$/.test(photo.src)) {
        throw new TypeError(`${photo.id}: src must be a local /photos/*.svg path`);
    }
    return Object.freeze({
        id: photo.id,
        albumId: photo.albumId,
        title: assertText(photo.title, "photo.title", 80),
        alt: assertText(photo.alt, "photo.alt", 200),
        credit: assertText(photo.credit, "photo.credit", 60),
        src: photo.src,
        width: photo.width,
        height: photo.height,
        hue: Number.isInteger(photo.hue) ? photo.hue : 200
    });
}

export function assertGallery({ albums, photos }) {
    if (!Array.isArray(albums) || !Array.isArray(photos)) throw new TypeError("albums and photos must be arrays");
    const validAlbums = albums.map(assertAlbum);
    const albumIds = new Set(validAlbums.map((a) => a.id));
    if (albumIds.size !== validAlbums.length) throw new TypeError("Duplicate album id");
    const validPhotos = photos.map((p) => assertPhoto(p, albumIds));
    if (new Set(validPhotos.map((p) => p.id)).size !== validPhotos.length) throw new TypeError("Duplicate photo id");
    return Object.freeze({ albums: Object.freeze(validAlbums), photos: Object.freeze(validPhotos) });
}

const photo = (id, albumId, title, alt, credit, hue) => ({ id, albumId, title, alt, credit, hue, src: `/photos/${id}.svg`, width: 1200, height: 800 });

export const gallery = assertGallery({
    albums: [
        { id: "grand-finals", title: "Grand Finals" },
        { id: "backstage", title: "Backstage" },
        { id: "fan-zone", title: "Fan Zone" }
    ],
    photos: [
        photo("final-circle", "grand-finals", "The final circle", "Two squads fight inside the last blue zone on the main stage screen.", "Tribunal Media Desk", 200),
        photo("trophy-lift", "grand-finals", "Trophy lift", "The winning squad raises the championship trophy under gold confetti.", "Tribunal Media Desk", 45),
        photo("caster-desk", "grand-finals", "Caster desk", "Two casters call the last fight from the broadcast desk.", "Minh Chau (fictional)", 280),
        photo("airdrop-crowd", "grand-finals", "Airdrop roar", "The arena crowd reacts as an airdrop lands on the big screen.", "Minh Chau (fictional)", 15),
        photo("warmup-room", "backstage", "Warm-up room", "Players check their headsets in the warm-up room before round 3.", "Backstage crew", 160),
        photo("coach-talk", "backstage", "Coach talk", "A coach sketches a rotation plan on a whiteboard for the squad.", "Backstage crew", 120),
        photo("referee-check", "backstage", "Referee check", "A referee inspects a player's peripherals before the match.", "Fair-play office", 330),
        photo("cosplay-lineup", "fan-zone", "Cosplay lineup", "Fans in level-3 helmet cosplay line up at the fan zone entrance.", "Fan zone team", 90),
        photo("pan-giveaway", "fan-zone", "Frying-pan giveaway", "A host hands out foam frying pans at the merch booth.", "Fan zone team", 25),
        photo("chicken-dinner", "fan-zone", "Chicken dinner", "Fans hold up 'Winner Winner Chicken Dinner' signs after the final.", "Fan zone team", 0)
    ]
});

/** Exact lookup by id; anything malformed or unknown → undefined. */
export function findPhoto(photos, id) {
    if (typeof id !== "string" || !ID.test(id)) return undefined;
    return photos.find((p) => p.id === id);
}
