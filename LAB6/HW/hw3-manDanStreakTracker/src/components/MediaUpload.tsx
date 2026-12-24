import React, { useId, useRef, useState } from 'react';
import { createPost } from '../lib/api';
import { auth } from '../lib/firebase';
import { checkFile, putFile, requestSignature } from '../lib/upload';
import type { Post } from '../types/post';

export interface MediaUploadProps {
  onPosted: (post: Post) => void;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Upload failed.');

/**
 * Sprint 2 (Part A) signed direct upload: client-side MIME/size guard ->
 * POST /api/v2/media/sign (Firebase ID token) -> PUT the File to R2/S3 ->
 * POST /api/v2/posts with only the CDN publicUrl.
 */
export const MediaUpload: React.FC<MediaUploadProps> = ({ onPosted }) => {
  const fileInputId = useId();
  const captionId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    setDone(null);
    const problem = picked ? checkFile(picked) : null;
    setError(problem);
    setFile(problem ? null : picked);
    if (problem) e.target.value = '';
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const user = auth?.currentUser;
    if (!file || !user) return;
    const problem = checkFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setUploading(true);
    setProgress(0);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const { uploadUrl, publicUrl } = await requestSignature(idToken, file);
      await putFile(uploadUrl, file, setProgress);
      const post = await createPost(idToken, { caption: caption.trim(), mediaUrl: publicUrl });
      onPosted(post);
      setDone('Reaction posted.');
      setCaption('');
      setFile(null);
      formRef.current?.reset();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <form ref={formRef} className="stack upload-container" onSubmit={(e) => void handleSubmit(e)} aria-busy={uploading}>
      <label htmlFor={fileInputId}>Upload Verified Evidence</label>
      <input id={fileInputId} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} disabled={uploading} aria-describedby={`${fileInputId}-hint`} />
      <small id={`${fileInputId}-hint`} className="muted">
        JPEG, PNG or WebP, up to 5 MB.
      </small>
      <label htmlFor={captionId}>Your reaction</label>
      <textarea id={captionId} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={280} rows={2} required disabled={uploading} />
      <button type="submit" disabled={uploading || !file || caption.trim() === ''}>
        {uploading ? 'Posting…' : 'Post reaction'}
      </button>
      {uploading ? <progress value={progress} max={100} aria-label="Upload progress" /> : null}
      {uploading ? <p role="status">Uploading {progress}%</p> : null}
      {done ? <p role="status">{done}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
};
