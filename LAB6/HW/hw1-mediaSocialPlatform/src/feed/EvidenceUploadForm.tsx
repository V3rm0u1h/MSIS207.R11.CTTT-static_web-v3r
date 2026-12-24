import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError, NewPostSchema, createPost, type NewPost } from "../lib/api";
import { parseForm, type FieldErrors } from "../auth/schemas";
import { ImageUpload, type UploadedImage } from "./ImageUpload";
import type { PendingPost, Post } from "./types";

interface EvidenceUploadFormProps {
    /** Display name shown on the optimistic card before the server answers. */
    authorName: string;
    onPending: (post: PendingPost) => void;
    onPosted: (post: Post) => void;
    onRollback: (clientId: string) => void;
}

type PostFieldErrors = FieldErrors<NewPost>;

/**
 * Sprint 2 flow with an optimistic update: the image is already in storage
 * (ImageUpload) when the form submits. The form is validated with Zod, a pending
 * card goes into the feed right away, and an authenticated JSON POST
 * /api/v2/posts follows. The card is replaced by the server post on success
 * and removed on failure. The clientId is kept until the post succeeds, so a
 * retry after a lost response cannot create a second post.
 */
export function EvidenceUploadForm({ authorName, onPending, onPosted, onRollback }: EvidenceUploadFormProps) {
    const id = useId();
    const [error, setError] = useState("");
    const [fieldErrors, setFieldErrors] = useState<PostFieldErrors>({});
    const [status, setStatus] = useState("");
    const [pending, setPending] = useState(false);
    const [image, setImage] = useState<UploadedImage | null>(null);
    const [uploading, setUploading] = useState(false);
    const [resetCount, setResetCount] = useState(0);
    const clientId = useRef<string>(crypto.randomUUID());
    const captionRef = useRef<HTMLTextAreaElement>(null);
    const sourceRef = useRef<HTMLInputElement>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending || uploading) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const caption = data.get("caption");
        const sourceUrl = data.get("sourceUrl");
        const parsed = parseForm(NewPostSchema, {
            caption: typeof caption === "string" ? caption : "",
            sourceUrl: typeof sourceUrl === "string" ? sourceUrl : "",
            ...(image ? { mediaPublicId: image.publicId } : {}),
            clientId: clientId.current
        });
        if (!parsed.ok) {
            setFieldErrors(parsed.errors);
            setStatus("");
            (parsed.errors.caption ? captionRef.current : sourceRef.current)?.focus();
            return;
        }
        const post = parsed.data;
        setFieldErrors({});
        setError("");
        setStatus("Posting…");
        setPending(true);
        onPending({ clientId: post.clientId, authorName, caption: post.caption, sourceUrl: post.sourceUrl ?? null, mediaUrl: image?.url ?? null });
        try {
            onPosted(await createPost(post));
            form.reset();
            setImage(null);
            setResetCount((n) => n + 1); // remount ImageUpload: clears file, preview, progress
            clientId.current = crypto.randomUUID();
            setStatus("Evidence posted.");
        } catch (err) {
            onRollback(post.clientId);
            setStatus("");
            setError(err instanceof ApiError ? Object.values(err.details)[0] ?? err.message : "Posting failed. Your post was not published; try again.");
        } finally {
            setPending(false);
        }
    }

    const captionError = fieldErrors.caption;
    const sourceError = fieldErrors.sourceUrl;

    return (
        <form className="upload-form" aria-labelledby={`${id}-title`} noValidate onSubmit={handleSubmit}>
            <h3 id={`${id}-title`}>Post evidence</h3>
            <p className="field">
                <label htmlFor={`${id}-caption`}>Caption</label>
                <textarea
                    ref={captionRef}
                    id={`${id}-caption`}
                    name="caption"
                    required
                    maxLength={500}
                    rows={3}
                    aria-invalid={captionError ? true : undefined}
                    aria-describedby={captionError ? `${id}-caption-error` : undefined}
                />
                {captionError ? <span id={`${id}-caption-error`} className="field-error">{captionError}</span> : null}
            </p>
            <p className="field">
                <label htmlFor={`${id}-source`}>Source link (optional)</label>
                <input
                    ref={sourceRef}
                    id={`${id}-source`}
                    name="sourceUrl"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    aria-invalid={sourceError ? true : undefined}
                    aria-describedby={sourceError ? `${id}-source-error` : undefined}
                />
                {sourceError ? <span id={`${id}-source-error`} className="field-error">{sourceError}</span> : null}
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
