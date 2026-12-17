/**
 * Asymmetric score — a pure function of the swipe history.
 *
 * The weights come from the LAB3 Situationship Analyzer
 * (LAB3/HW/HenHoNhungKhongYeu): "Em có trăm lần (×0.1) chẳng bằng ai đó một
 * phần (×50)". Nothing here is stored in state: the deck keeps only the undo
 * stack of swipes, and every metric below is recomputed from it on render, so
 * an undo can never leave a stale score behind.
 */
import { assertDirection } from "./cards.js";

export const MY_WEIGHT = 0.1;
export const RIVAL_WEIGHT = 50;
/** Releasing a red-flag situationship is rewarded… */
export const WISE_EXIT_BONUS = 10;
/** …but releasing someone who was not a red flag costs less than it gains. */
export const LOST_CHANCE_PENALTY = 4;

/** Per-card derived facts. */
export function cardImpact(card) {
    const myImpact = card.myTries * MY_WEIGHT;
    const rivalImpact = card.rivalTries * RIVAL_WEIGHT;
    return { myImpact, rivalImpact, isRedFlag: myImpact < rivalImpact };
}

/**
 * Points for one swipe. The two directions are scored on different scales on
 * purpose (asymmetric):
 *  - RIGHT ("Cố thêm") earns the real effort difference, myImpact − rivalImpact,
 *    which is heavily negative on a red flag because the rival weighs 500×.
 *  - LEFT ("Dừng lại") earns a fixed +WISE_EXIT_BONUS on a red flag and only
 *    −LOST_CHANCE_PENALTY otherwise.
 */
export function swipePoints(card, direction) {
    assertDirection(direction);
    const { myImpact, rivalImpact, isRedFlag } = cardImpact(card);
    if (direction === "RIGHT") return myImpact - rivalImpact;
    return isRedFlag ? WISE_EXIT_BONUS : -LOST_CHANCE_PENALTY;
}

/** Removes floating-point noise (0.1 × 3 = 0.30000000000000004). */
const round2 = (value) => Math.round(value * 100) / 100;

/**
 * Every game metric, derived from the swipes (oldest → newest).
 * @param {ReadonlyArray<{card: object, direction: "LEFT"|"RIGHT"}>} swipes
 */
export function deriveScore(swipes) {
    if (!Array.isArray(swipes)) {
        throw new TypeError("deriveScore expects an array of swipes");
    }
    let score = 0;
    let kept = 0;
    let released = 0;
    let wiseExits = 0;
    let wastedEffort = 0;
    let myImpactTotal = 0;
    let rivalImpactTotal = 0;

    for (const { card, direction } of swipes) {
        const { myImpact, rivalImpact, isRedFlag } = cardImpact(card);
        score += swipePoints(card, direction);
        if (direction === "RIGHT") {
            kept += 1;
            myImpactTotal += myImpact;
            rivalImpactTotal += rivalImpact;
            if (isRedFlag) wastedEffort += myImpact;
        } else {
            released += 1;
            if (isRedFlag) wiseExits += 1;
        }
    }

    return Object.freeze({
        swiped: swipes.length,
        kept,
        released,
        wiseExits,
        wastedEffort: round2(wastedEffort),
        myImpact: round2(myImpactTotal),
        rivalImpact: round2(rivalImpactTotal),
        score: round2(score)
    });
}

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const formatNumber = (value) => numberFormat.format(value);
