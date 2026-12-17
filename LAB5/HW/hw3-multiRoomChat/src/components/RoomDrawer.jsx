import { useEffect, useRef } from "react";
import { useAppDispatch, useAppState } from "../context/AppStore";
import { ROOMS } from "../lib/rooms";

export const DRAWER_ID = "room-drawer";

// Room list. Below 600px of workspace width (@container) it is a drawer that
// the toggle opens (aria-expanded); from 600px it is a permanent sidebar and
// the toggle is not rendered visually. Escape closes an open drawer and
// returns focus to the toggle.
export default function RoomDrawer({ toggleRef }) {
    const { activeRoom, drawerOpen } = useAppState();
    const dispatch = useAppDispatch();
    const firstRef = useRef(null);

    useEffect(() => {
        if (drawerOpen) firstRef.current?.focus();
    }, [drawerOpen]);

    const onKeyDown = (event) => {
        if (event.key === "Escape" && drawerOpen) {
            dispatch({ type: "CLOSE_DRAWER" });
            toggleRef.current?.focus();
        }
    };

    return (
        <nav id={DRAWER_ID} className="drawer" data-open={drawerOpen} aria-label="Rooms" onKeyDown={onKeyDown}>
            <ul className="drawer__list">
                {ROOMS.map((room, i) => (
                    <li key={room.id}>
                        <button
                            ref={i === 0 ? firstRef : undefined}
                            type="button"
                            className="drawer__room"
                            aria-current={room.id === activeRoom ? "page" : undefined}
                            onClick={() => dispatch({ type: "SELECT_ROOM", payload: room.id })}
                        >
                            <span lang={room.lang} className="drawer__label">{room.label}</span>
                            <small>{room.purpose}</small>
                        </button>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
