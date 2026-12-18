import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// jsdom has no object URLs; give previews a deterministic stand-in.
if (typeof URL.createObjectURL !== "function") {
    let n = 0;
    URL.createObjectURL = () => `blob:test/${++n}`;
    URL.revokeObjectURL = () => {};
}

/*
 * jsdom does not implement HTMLDialogElement's modal methods. Minimal,
 * spec-faithful polyfill (same contract as LAB4 HW3): showModal() on an open
 * dialog throws, close() fires "close" asynchronously, Escape fires a
 * cancelable "cancel" then closes. Native behaviour is checked in Edge by e2e.
 */
if (typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal !== "function") {
    Object.assign(HTMLDialogElement.prototype, {
        showModal(this: HTMLDialogElement) {
            if (this.open) throw new DOMException("Dialog is already open", "InvalidStateError");
            this.setAttribute("open", "");
        },
        close(this: HTMLDialogElement, returnValue?: string) {
            if (!this.open) return;
            if (returnValue !== undefined) this.returnValue = String(returnValue);
            this.removeAttribute("open");
            setTimeout(() => this.dispatchEvent(new Event("close")), 0);
        }
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !(event.target instanceof Element)) return;
        const dialog = event.target.closest("dialog[open]");
        if (!(dialog instanceof HTMLDialogElement)) return;
        if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
    });
}
