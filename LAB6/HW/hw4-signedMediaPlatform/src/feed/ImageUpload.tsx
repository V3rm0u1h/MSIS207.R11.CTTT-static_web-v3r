import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { ApiError, ACCEPTED_IMAGE_TYPES, signUpload, type AcceptedImageType } from "../lib/api";
import { UploadAbortedError, uploadWithProgress } from "../lib/upload";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface UploadedImage {
    publicId: string;
    url: string;
    width: number;
    height: number;
}

export interface ImageUploadProps {
    /** Called once the bytes are in storage; null when the image is removed or fails. */
    onChange: (image: UploadedImage | null) => void;
    /** Reports whether an upload is in flight (the form disables submit meanwhile). */
    onBusyChange: (busy: boolean) => void;
}

type Phase = "idle" | "signing" | "uploading" | "done" | "error";

function isAccepted(type: string): type is AcceptedImageType {
    return (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(type);
}

function formatBytes(n: number) {
    return n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} kB`;
}

/**
 * ImageUpload: validates locally, asks the API for Cloudinary signed
 * parameters, streams native FormData with XHR, and shows an animated native
 * <progress>. Screen readers get coarse announcements (every 25 %) rather
 * than one per progress event.
 */
export function ImageUpload({ onChange, onBusyChange }: ImageUploadProps) {
    const id = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const controllerRef = useRef<AbortController | null>(null);
    const [phase, setPhase] = useState<Phase>("idle");
    const [percent, setPercent] = useState(0);
    const [announcement, setAnnouncement] = useState("");
    const [error, setError] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);

    // Revoke each preview URL when it is replaced or on unmount.
    useEffect(() => {
        if (!preview) return;
        return () => URL.revokeObjectURL(preview);
    }, [preview]);

    // Abort an in-flight upload if the component unmounts.
    useEffect(() => () => controllerRef.current?.abort(), []);

    function reset(message = "") {
        controllerRef.current?.abort();
        controllerRef.current = null;
        setPhase("idle");
        setPercent(0);
        setFile(null);
        setPreview(null);
        setAnnouncement(message);
        onChange(null);
        onBusyChange(false);
        if (inputRef.current) inputRef.current.value = "";
    }

    async function start(selected: File) {
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        setError("");
        setFile(selected);
        setPreview(URL.createObjectURL(selected));
        setPercent(0);
        setPhase("signing");
        setAnnouncement("Preparing upload…");
        onChange(null);
        onBusyChange(true);
        let lastStep = 0;
        try {
            const signed = await signUpload(selected);
            if (controller.signal.aborted) throw new UploadAbortedError();
            setPhase("uploading");
            const result = await uploadWithProgress(signed, selected, {
                signal: controller.signal,
                onProgress: (fraction) => {
                    const pct = Math.round(fraction * 100);
                    setPercent(pct);
                    const step = Math.floor(pct / 25) * 25;
                    if (step > lastStep && step < 100) {
                        lastStep = step;
                        setAnnouncement(`Uploading image, ${step}%`);
                    }
                }
            });
            setPhase("done");
            setAnnouncement("Image uploaded.");
            onChange({ publicId: result.public_id, url: result.secure_url, width: result.width, height: result.height });
        } catch (err) {
            if (err instanceof UploadAbortedError) return; // reset() already updated the UI
            setPhase("error");
            setAnnouncement("");
            setError(
                err instanceof ApiError
                    ? Object.values(err.details)[0] ?? err.message
                    : err instanceof Error && /format|image file|too large/i.test(err.message)
                      ? `The image was refused: ${err.message}.`
                      : "The image could not be uploaded. Try again."
            );
            onChange(null);
        } finally {
            if (controllerRef.current === controller) {
                controllerRef.current = null;
                onBusyChange(false);
            }
        }
    }

    function handleChange(event: ChangeEvent<HTMLInputElement>) {
        const selected = event.currentTarget.files?.[0];
        if (!selected) return reset();
        if (!isAccepted(selected.type)) {
            reset();
            return setError("Choose a JPEG, PNG or WebP image.");
        }
        if (selected.size > MAX_IMAGE_BYTES) {
            reset();
            return setError("Image must be 5 MB or smaller.");
        }
        void start(selected);
    }

    const busy = phase === "signing" || phase === "uploading";
    const progressLabelId = `${id}-progress-label`;

    return (
        <fieldset className="image-upload">
            <legend>Image (optional)</legend>
            <p className="field">
                <label htmlFor={`${id}-file`}>Choose image (JPEG, PNG or WebP, up to 5 MB)</label>
                <input
                    ref={inputRef}
                    id={`${id}-file`}
                    type="file"
                    accept={ACCEPTED_IMAGE_TYPES.join(",")}
                    aria-describedby={error ? `${id}-error` : undefined}
                    onChange={handleChange}
                />
            </p>
            {file && preview ? (
                <figure className="upload-preview">
                    <img src={preview} alt={`Preview of ${file.name}`} />
                    <figcaption>
                        {file.name} · {formatBytes(file.size)}
                    </figcaption>
                </figure>
            ) : null}
            {busy || phase === "done" ? (
                <p className="upload-progress">
                    <label id={progressLabelId} htmlFor={`${id}-progress`}>
                        {phase === "done" ? "Upload complete" : phase === "signing" ? "Preparing upload" : "Uploading image"}
                    </label>
                    <progress
                        id={`${id}-progress`}
                        className={busy ? "is-active" : undefined}
                        max={100}
                        value={phase === "signing" ? undefined : percent}
                        aria-valuetext={phase === "signing" ? "Preparing" : `${percent}%`}
                    >
                        {percent}%
                    </progress>
                    <output htmlFor={`${id}-progress`} aria-hidden="true">{phase === "signing" ? "…" : `${percent}%`}</output>
                </p>
            ) : null}
            <p className="upload-actions">
                {busy ? (
                    <button type="button" onClick={() => reset("Upload cancelled.")}>Cancel upload</button>
                ) : file && phase === "done" ? (
                    <button type="button" onClick={() => reset("Image removed.")}>Remove image</button>
                ) : null}
            </p>
            <p role="status" className="form-status">{announcement}</p>
            <p id={`${id}-error`} role="alert" className="form-error">{error}</p>
        </fieldset>
    );
}
