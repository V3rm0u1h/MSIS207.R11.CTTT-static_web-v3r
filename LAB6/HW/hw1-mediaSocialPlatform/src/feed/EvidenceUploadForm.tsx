import { useId, useState, type FormEvent } from "react";
import { ApiError, createPost, type NewPost } from "../lib/api";
import { ImageUpload, type UploadedImage } from "./ImageUpload";
import type { Post } from "./types";

interface EvidenceUploadFormProps {
    onPosted: (post: Post) => void;
}

/**
 * Sprint 2 flow: the image is already in storage (ImageUpload) by the time
 * the form submits; the submit is an authenticated JSON POST /api/v2/posts.
 */
export function EvidenceUploadForm({ onPosted }: EvidenceUploadFormProps) {
    const id = useId();
    const [error, setError] = useState("");
    const [status, setStatus] = useState("");
    const [pending, setPending] = useState(false);
    const [image, setImage] = useState<UploadedImage | null>(null);
    const [uploading, setUploading] = useState(false);
    const [resetCount, setResetCount] = useState(0);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending || uploading) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const post: NewPost = { caption: String(data.get("caption") ?? "") };
        const source = String(data.get("sourceUrl") ?? "").trim();
        if (source) post.sourceUrl = source;
        if (image) post.mediaPublicId = image.publicId;

        setError("");
        setStatus("Saving post…");
        setPending(true);
        try {
            onPosted(await createPost(post));
            form.reset();
            setImage(null);
            setResetCount((n) => n + 1); // remount ImageUpload: clears file, preview, progress
            setStatus("Evidence posted.");
        } catch (err) {
            setStatus("");
            setError(err instanceof ApiError ? Object.values(err.details)[0] ?? err.message : "Posting failed. Try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <form className="upload-form" aria-labelledby={`${id}-title`} onSubmit={handleSubmit}>
            <h3 id={`${id}-title`}>Post evidence</h3>
            <p className="field">
                <label htmlFor={`${id}-caption`}>Caption</label>
                <textarea id={`${id}-caption`} name="caption" required maxLength={500} rows={3} />
            </p>
            <p className="field">
                <label htmlFor={`${id}-source`}>Source link (optional)</label>
                <input id={`${id}-source`} name="sourceUrl" type="url" inputMode="url" placeholder="https://" />
            </p>
            <ImageUpload key={resetCount} onChange={setImage} onBusyChange={setUploading} />
            <p role="alert" className="form-error">{error}</p>
            <p role="status" className="form-status">{status}</p>
            <button type="submit" disabled={pending || uploading}>
                {uploading ? "Waiting for upload…" : pending ? "Posting…" : "Post evidence"}
            </button>
        </form>
    );
}
