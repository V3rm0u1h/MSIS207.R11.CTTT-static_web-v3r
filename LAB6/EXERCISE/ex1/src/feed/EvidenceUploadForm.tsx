import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError, createPost, signUpload, uploadToStorage, type NewPost } from "../lib/api";
import type { Post } from "./types";

interface EvidenceUploadFormProps {
    onPosted: (post: Post) => void;
}

const MAX_BYTES = 5 * 1024 * 1024;

export function EvidenceUploadForm({ onPosted }: EvidenceUploadFormProps) {
    const id = useId();
    const formRef = useRef<HTMLFormElement>(null);
    const [error, setError] = useState("");
    const [status, setStatus] = useState("");
    const [pending, setPending] = useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const input = form.elements.namedItem("media");
        const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
        if (file && file.size > MAX_BYTES) {
            setError("Image must be 5 MB or smaller.");
            return;
        }
        const post: NewPost = { caption: String(data.get("caption") ?? "") };
        const source = String(data.get("sourceUrl") ?? "").trim();
        if (source) post.sourceUrl = source;

        setError("");
        setPending(true);
        try {
            if (file) {
                setStatus("Uploading image…");
                const signed = await signUpload(file);
                await uploadToStorage(signed, file);
                post.mediaKey = signed.key;
            }
            setStatus("Saving post…");
            onPosted(await createPost(post));
            formRef.current?.reset();
            setStatus("Evidence posted.");
        } catch (err) {
            setStatus("");
            const detail = err instanceof ApiError ? Object.values(err.details)[0] ?? err.message : "Upload failed. Try again.";
            setError(detail);
        } finally {
            setPending(false);
        }
    }

    return (
        <form ref={formRef} className="upload-form" aria-labelledby={`${id}-title`} onSubmit={handleSubmit}>
            <h3 id={`${id}-title`}>Post evidence</h3>
            <p className="field">
                <label htmlFor={`${id}-caption`}>Caption</label>
                <textarea id={`${id}-caption`} name="caption" required maxLength={500} rows={3} />
            </p>
            <p className="field">
                <label htmlFor={`${id}-source`}>Source link (optional)</label>
                <input id={`${id}-source`} name="sourceUrl" type="url" inputMode="url" placeholder="https://" />
            </p>
            <p className="field">
                <label htmlFor={`${id}-media`}>Image (JPEG, PNG or WebP, up to 5 MB)</label>
                <input id={`${id}-media`} name="media" type="file" accept="image/jpeg,image/png,image/webp" />
            </p>
            <p role="alert" className="form-error">{error}</p>
            <p role="status" className="form-status">{status}</p>
            <button type="submit" disabled={pending}>{pending ? "Posting…" : "Post evidence"}</button>
        </form>
    );
}
