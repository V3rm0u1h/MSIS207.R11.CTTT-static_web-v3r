import { useId } from "react";

const LOAD_STATUSES = ["online", "offline"];

/**
 * Persistence banner: where progress is saved, writes in flight, and the
 * recovery actions. Errors use role="alert"; routine progress is polite.
 */
export default function SyncStatus({ load, sync, onReset, onResync }) {
    if (load === null || typeof load !== "object" || !LOAD_STATUSES.includes(load.status)) {
        throw new TypeError("SyncStatus needs a loaded deck state (online or offline)");
    }
    if (sync === null || typeof sync !== "object" || !Number.isInteger(sync.pending)) {
        throw new TypeError("SyncStatus needs a sync object with an integer pending count");
    }
    if (typeof onReset !== "function" || typeof onResync !== "function") {
        throw new TypeError("SyncStatus needs onReset and onResync functions");
    }
    const titleId = useId();
    const online = load.status === "online";

    let message;
    if (!online) message = "Offline: không kết nối được máy chủ, tiến trình sẽ không được lưu.";
    else if (sync.error) message = null;
    else if (sync.pending > 0) message = "Đang lưu…";
    else message = "Đã lưu vào MongoDB.";

    return (
        <section className="panel sync-status" aria-labelledby={titleId} data-sync={online ? (sync.error ? "error" : "online") : "offline"}>
            <h2 id={titleId}>Persistence</h2>
            {message !== null && (
                <p role="status" aria-live="polite" data-pending={sync.pending}>
                    {message}
                </p>
            )}
            {online && sync.error && (
                <p role="alert">
                    Lưu thất bại ({sync.error}). Các thay đổi sau đó chưa được lưu — tải lại từ máy chủ để đồng bộ.
                </p>
            )}
            {load.notice && <p>{load.notice}</p>}
            <menu className="sync-status__actions" aria-label="Persistence actions">
                {(!online || sync.error) && (
                    <li>
                        <button type="button" onClick={onResync}>
                            {online ? "Đồng bộ lại" : "Thử kết nối lại"}
                        </button>
                    </li>
                )}
                <li>
                    <button type="button" onClick={onReset}>
                        Chơi lại từ đầu
                    </button>
                </li>
            </menu>
        </section>
    );
}
