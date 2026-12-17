import { isRouteErrorResponse, Link, useRouteError } from "react-router";

/**
 * Route-level error boundary (errorElement). A render error inside a route,
 * for example a TypeError from a dossier type guard, shows this panel instead
 * of unmounting the whole app. The raw error text is not rendered: it may
 * contain URL- or data-controlled strings.
 */
export default function RouteErrorBoundary() {
    const error = useRouteError();
    const status = isRouteErrorResponse(error) ? error.status : null;
    return (
        <section className="route-error" aria-labelledby="route-error-heading">
            <h2 id="route-error-heading">{status === 404 ? "Page not found" : "Something went wrong"}</h2>
            <p role="alert">
                {status === 404
                    ? "This page does not exist."
                    : "This dossier could not be displayed. The rest of the tribunal still works."}
            </p>
            <Link to="/dossier">Back to all cases</Link>
        </section>
    );
}
