import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

/*
 * jsdom (v30) does not implement HTMLDialogElement's methods. This minimal
 * polyfill follows the spec points the gallery relies on, so unit tests do
 * not pass on behaviour a browser would not have:
 *  - showModal() on an open dialog throws InvalidStateError;
 *  - close() is a no-op on a closed dialog, otherwise removes `open` and
 *    fires "close" ASYNCHRONOUSLY (the spec queues it as a task);
 *  - Escape fires a cancelable "cancel", then closes;
 *  - submitting a <form method="dialog"> closes its dialog.
 * Real native behaviour is verified in Edge by the Playwright suite.
 */
if (typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal !== "function") {
    Object.assign(HTMLDialogElement.prototype, {
        showModal() {
            if (this.open) throw new DOMException("Dialog is already open", "InvalidStateError");
            this.setAttribute("open", "");
        },
        close(returnValue) {
            if (!this.open) return;
            if (returnValue !== undefined) this.returnValue = String(returnValue);
            this.removeAttribute("open");
            setTimeout(() => this.dispatchEvent(new Event("close")), 0);
        }
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        const dialog = event.target.closest?.("dialog[open]");
        if (!dialog) return;
        const cancel = new Event("cancel", { cancelable: true });
        if (dialog.dispatchEvent(cancel)) dialog.close();
    });
    document.addEventListener("submit", (event) => {
        const form = event.target;
        if (form.getAttribute("method") !== "dialog") return;
        event.preventDefault();
        form.closest("dialog")?.close(event.submitter?.value);
    });
}
