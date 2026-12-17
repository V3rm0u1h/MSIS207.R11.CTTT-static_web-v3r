import { useEffect, useEffectEvent, useRef, useState } from "react";
import { commandForKey, directionForDrag } from "./swipeInput.js";

/**
 * Keyboard half of the dual listener: one window keydown listener for the
 * component's whole life. useEffectEvent lets it always call the latest
 * `onCommand` without re-subscribing on every render.
 */
export function useDeckKeyboard(onCommand) {
    if (typeof onCommand !== "function") {
        throw new TypeError("useDeckKeyboard needs an onCommand function");
    }
    const handleCommand = useEffectEvent(onCommand);

    useEffect(() => {
        function onKeyDown(event) {
            const command = commandForKey(event);
            if (command === null) return;
            // Claim the key so the arrow does not also scroll the page.
            event.preventDefault();
            handleCommand(command);
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []);
}

/**
 * Pointer half: mouse, pen and touch through one Pointer Events code path.
 * Returns the live horizontal offset (for the drag transform) and the
 * handlers to spread on the card. Pointer capture keeps the drag alive when
 * the finger leaves the card; pointercancel (the browser took the gesture,
 * e.g. for vertical scrolling) always snaps back without swiping.
 */
export function useSwipeGesture(onSwipe) {
    if (typeof onSwipe !== "function") {
        throw new TypeError("useSwipeGesture needs an onSwipe function");
    }
    const [dragX, setDragX] = useState(0);
    // { pointerId, startX } while a drag is active, otherwise null.
    const drag = useRef(null);

    function end() {
        drag.current = null;
        setDragX(0);
    }

    const handlers = {
        onPointerDown(event) {
            // Primary button / first touch only; a second finger is ignored.
            if (drag.current !== null || event.isPrimary === false || event.button !== 0) return;
            drag.current = { pointerId: event.pointerId, startX: event.clientX };
            event.currentTarget.setPointerCapture?.(event.pointerId);
        },
        onPointerMove(event) {
            if (drag.current?.pointerId !== event.pointerId) return;
            setDragX(event.clientX - drag.current.startX);
        },
        onPointerUp(event) {
            if (drag.current?.pointerId !== event.pointerId) return;
            const direction = directionForDrag(event.clientX - drag.current.startX);
            end();
            if (direction !== null) onSwipe(direction);
        },
        onPointerCancel(event) {
            if (drag.current?.pointerId !== event.pointerId) return;
            end();
        }
    };

    return { dragX, handlers };
}
