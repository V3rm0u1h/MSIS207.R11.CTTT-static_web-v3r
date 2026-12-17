import { useRef } from "react";
import { useAppDispatch, useAppState } from "../context/AppStore";
import { ROOMS } from "../lib/rooms";
import RoomDrawer, { DRAWER_ID } from "./RoomDrawer";
import RoomPane from "./RoomPane";

// The workspace is a CSS size container (container-name: workspace). Its own
// width, not the viewport's, decides drawer vs sidebar (@container, 600px).
export default function ChatWorkspace() {
    const { activeRoom, drawerOpen } = useAppState();
    const dispatch = useAppDispatch();
    const toggleRef = useRef(null);
    const room = ROOMS.find((r) => r.id === activeRoom) ?? ROOMS[0];

    return (
        <section className="workspace" aria-label="Chat workspace">
            <button
                ref={toggleRef}
                type="button"
                className="button workspace__toggle"
                aria-expanded={drawerOpen}
                aria-controls={DRAWER_ID}
                onClick={() => dispatch({ type: "TOGGLE_DRAWER" })}
            >
                Rooms <span aria-hidden="true">{drawerOpen ? "▴" : "▾"}</span>
            </button>
            <RoomDrawer toggleRef={toggleRef} />
            <RoomPane key={room.id} room={room} />
        </section>
    );
}
