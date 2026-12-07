import { isValidClip } from "../components/EvidenceGrid";
import { toSafeUrl } from "../utils/safeUrl";

// Single clip dataset. Shape per clip:
// { clip_id, title, description, source?, recorded_at?, media_url?, is_demo? }

// Verified evidence goes here. Intentionally empty: never placeholders.
export const EVIDENCE_CLIPS = [];

// Public-domain (CC0) sample videos from MDN, used only to exercise the Reels
// viewport until real clips exist. Clearly labelled and never shown in the archive.
const MDN_CC0 = "https://mdn.github.io/shared-assets/videos";
export const DEMO_CLIPS = [
    { file: "flower.mp4", name: "Flower" },
    { file: "friday.mp4", name: "Friday" },
    { file: "flower.mp4", name: "Flower" },
    { file: "friday.mp4", name: "Friday" }
].map(({ file, name }, i, all) => ({
    clip_id: `demo-${i + 1}`,
    title: `Demo clip (CC0) · ${name}`,
    description: `Public-domain sample video ${i + 1} of ${all.length}, used to test the Reels viewport. Not evidence.`,
    source: "MDN Web Docs sample media, CC0",
    media_url: `${MDN_CC0}/${file}`,
    is_demo: true
}));

const playable = (clips) => clips.filter((clip) => isValidClip(clip) && toSafeUrl(clip.media_url));

// Reels play real evidence clips that have media; demo clips only fill in when there are none.
const evidenceReels = playable(EVIDENCE_CLIPS);
export const REEL_CLIPS = evidenceReels.length > 0 ? evidenceReels : playable(DEMO_CLIPS);
