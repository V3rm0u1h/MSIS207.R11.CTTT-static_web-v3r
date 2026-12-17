import { useId } from "react";
import { assertCard, DIRECTION_LABELS } from "../deck/cards.js";
import { cardImpact, formatNumber, MY_WEIGHT, RIVAL_WEIGHT } from "../deck/score.js";
import { useSwipeGesture } from "../hooks/useSwipeInput.js";
import { directionForDrag } from "../hooks/swipeInput.js";

/**
 * The front card. Draggable with any pointer; the buttons in DeckControls and
 * the arrow keys do the same thing (WCAG 2.5.7: dragging has a single-pointer
 * alternative). All text is rendered as React text nodes (Rule 3).
 */
export default function SwipeCard({ card, onSwipe }) {
    const safeCard = assertCard(card);
    const { dragX, handlers } = useSwipeGesture(onSwipe);
    const titleId = useId();
    const { myImpact, rivalImpact, isRedFlag } = cardImpact(safeCard);
    // Which way the card would go if released now (null = snap back).
    const pending = directionForDrag(dragX);

    return (
        <article
            className="swipe-card"
            aria-labelledby={titleId}
            data-card-id={safeCard.id}
            data-dragging={dragX !== 0}
            data-pending={pending ?? "NONE"}
            style={{ transform: `translateX(${dragX}px) rotate(${dragX / 24}deg)` }}
            {...handlers}
        >
            <header>
                <h3 id={titleId}>{safeCard.name}</h3>
                <p className="swipe-card__tagline">{safeCard.tagline}</p>
            </header>
            <dl className="swipe-card__facts">
                <dt>Em cố gắng</dt>
                <dd>{safeCard.myTries} × {MY_WEIGHT} = {formatNumber(myImpact)}</dd>
                <dt>Người ta cố gắng</dt>
                <dd>{safeCard.rivalTries} × {RIVAL_WEIGHT} = {formatNumber(rivalImpact)}</dd>
            </dl>
            <p className="swipe-card__flag" data-red-flag={isRedFlag}>
                <span aria-hidden="true">{isRedFlag ? "⚠ " : "✓ "}</span>
                {isRedFlag ? "Red flag: em có trăm lần chẳng bằng ai đó một phần" : "Ổn: hai bên cùng cố gắng"}
            </p>
            {pending !== null && (
                <p className="swipe-card__hint" aria-hidden="true">
                    {pending === "LEFT" ? "← " : ""}{DIRECTION_LABELS[pending]}{pending === "RIGHT" ? " →" : ""}
                </p>
            )}
        </article>
    );
}
