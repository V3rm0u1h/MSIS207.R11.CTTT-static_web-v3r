import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { checkFile, MAX_UPLOAD_BYTES } from '../lib/upload';
import { MediaUpload } from './MediaUpload';

vi.mock('../lib/firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'id-token' } } }));

const CDN = 'https://cdn.example/evidence-cdn';
const UPLOAD_URL = `${CDN}/evidence/fan1/1767225600000.png?X-Amz-Signature=abc`;
const PUBLIC_URL = `${CDN}/evidence/fan1/1767225600000.png`;

/** Fake XHR: records the PUT, fires progress, answers with `status`. */
class FakeXhr {
  static status = 200;
  static sent: Array<{ method: string; url: string; headers: Record<string, string>; body: unknown }> = [];
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  private req = { method: '', url: '', headers: {} as Record<string, string> };
  open(method: string, url: string) {
    this.req = { method, url, headers: {} };
  }
  setRequestHeader(name: string, value: string) {
    this.req.headers[name] = value;
  }
  abort() {
    this.onabort?.();
  }
  send(body: unknown) {
    FakeXhr.sent.push({ ...this.req, body });
    this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
    setTimeout(() => {
      this.status = FakeXhr.status;
      this.onload?.();
    }, 0);
  }
}

const png = (bytes = 2048, type = 'image/png', name = 'reaction.png') => new File([new Uint8Array(bytes)], name, { type });

let fetchMock: Mock<typeof fetch>;
beforeEach(() => {
  FakeXhr.sent = [];
  FakeXhr.status = 200;
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url === '/api/v2/media/sign') return Response.json({ uploadUrl: UPLOAD_URL, publicUrl: PUBLIC_URL, expiresIn: 120 });
    if (url === '/api/v2/posts' && init?.method === 'POST') {
      const body = JSON.parse(init.body as string) as { caption: string; mediaUrl: string };
      return Response.json({ _id: 'p1', authorUid: 'fan1', username: 'Fan', createdAt: '2026-01-01T00:00:00.000Z', ...body }, { status: 201 });
    }
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('checkFile (tier 1 guard)', () => {
  it('accepts JPEG/PNG/WebP up to 5 MB and rejects the rest', () => {
    expect(checkFile(png())).toBeNull();
    expect(checkFile(png(10, 'image/jpeg', 'a.jpg'))).toBeNull();
    expect(checkFile(png(10, 'image/webp', 'a.webp'))).toBeNull();
    expect(checkFile(png(MAX_UPLOAD_BYTES))).toBeNull();
    expect(checkFile(png(MAX_UPLOAD_BYTES + 1))).toBe('File exceeds 5MB limit.');
    expect(checkFile(png(10, 'image/gif', 'a.gif'))).toMatch(/JPEG, PNG or WebP/);
    expect(checkFile(png(10, 'image/svg+xml', 'a.svg'))).toMatch(/JPEG, PNG or WebP/);
    expect(checkFile(png(0))).toMatch(/empty/);
  });
});

describe('MediaUpload', () => {
  it('sign -> PUT (no Authorization, exact Content-Type) -> POST post with the CDN publicUrl', async () => {
    const onPosted = vi.fn();
    const user = userEvent.setup();
    render(<MediaUpload onPosted={onPosted} />);
    await user.upload(screen.getByLabelText('Upload Verified Evidence'), png());
    await user.type(screen.getByLabelText('Your reaction'), 'Sack the bus driver');
    await user.click(screen.getByRole('button', { name: 'Post reaction' }));
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));

    const [signUrl, signInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(signUrl).toBe('/api/v2/media/sign');
    expect(JSON.parse(signInit.body as string)).toEqual({ mimeType: 'image/png', size: 2048 });
    expect(new Headers(signInit.headers).get('authorization')).toBe('Bearer id-token');

    expect(FakeXhr.sent).toHaveLength(1);
    expect(FakeXhr.sent[0]).toMatchObject({ method: 'PUT', url: UPLOAD_URL, headers: { 'Content-Type': 'image/png' } });
    expect(Object.keys(FakeXhr.sent[0]?.headers ?? {})).not.toContain('Authorization');
    expect(FakeXhr.sent[0]?.body).toBeInstanceOf(File);

    const [, postInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(postInit.body as string)).toEqual({ caption: 'Sack the bus driver', mediaUrl: PUBLIC_URL });
    expect(screen.getByRole('status')).toHaveTextContent('Reaction posted.');
  });

  it('rejects an oversized or wrong-type file before any request', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<MediaUpload onPosted={vi.fn()} />);
    await user.upload(screen.getByLabelText('Upload Verified Evidence'), png(MAX_UPLOAD_BYTES + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('File exceeds 5MB limit.');
    await user.upload(screen.getByLabelText('Upload Verified Evidence'), png(10, 'image/gif', 'a.gif'));
    expect(screen.getByRole('alert')).toHaveTextContent(/JPEG, PNG or WebP/);
    expect(screen.getByRole('button', { name: 'Post reaction' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a storage rejection shows an alert, posts nothing and re-enables the form (finally)', async () => {
    FakeXhr.status = 403;
    const onPosted = vi.fn();
    const user = userEvent.setup();
    render(<MediaUpload onPosted={onPosted} />);
    await user.upload(screen.getByLabelText('Upload Verified Evidence'), png());
    await user.type(screen.getByLabelText('Your reaction'), 'x');
    await user.click(screen.getByRole('button', { name: 'Post reaction' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage rejected the upload (403)');
    expect(onPosted).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Upload Verified Evidence')).toBeEnabled();
  });

  it('a 401 from the sign endpoint is shown and nothing is uploaded', async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(Response.json({ error: 'Invalid or expired token' }, { status: 401 })));
    const user = userEvent.setup();
    render(<MediaUpload onPosted={vi.fn()} />);
    await user.upload(screen.getByLabelText('Upload Verified Evidence'), png());
    await user.type(screen.getByLabelText('Your reaction'), 'x');
    await user.click(screen.getByRole('button', { name: 'Post reaction' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid or expired token');
    expect(FakeXhr.sent).toHaveLength(0);
  });
});
