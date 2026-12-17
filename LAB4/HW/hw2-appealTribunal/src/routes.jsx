import { Navigate, Outlet } from "react-router";
import { ServerClockProvider } from "./hooks/ServerClock.jsx";
import RouteErrorBoundary from "./components/RouteErrorBoundary.jsx";
import { dossiers as defaultDossiers } from "./data/dossiers.js";
import DossierLayout from "./layouts/DossierLayout.jsx";
import DossierDetail from "./pages/DossierDetail.jsx";
import DossierIndex from "./pages/DossierIndex.jsx";

/**
 * React Router v7 route objects (data router, so errorElement works):
 *   /                      → redirect to /dossier
 *   /dossier               → DossierLayout (sidebar + Outlet)
 *     index                → DossierIndex
 *     :playerID            → DossierDetail (own errorElement: the sidebar stays)
 *     *                    → 404 inside the layout
 *   anything else          → redirect to /dossier
 */
export function createRoutes(dossiers = defaultDossiers) {
    return [
        {
            path: "/",
            // Measures the server clock delta once for every SLA countdown.
            element: (
                <ServerClockProvider>
                    <Outlet />
                </ServerClockProvider>
            ),
            errorElement: <RouteErrorBoundary />,
            children: [
                { index: true, element: <Navigate to="/dossier" replace /> },
                {
                    path: "dossier",
                    element: <DossierLayout dossiers={dossiers} />,
                    children: [
                        { index: true, element: <DossierIndex dossiers={dossiers} /> },
                        {
                            path: ":playerID",
                            element: <DossierDetail dossiers={dossiers} />,
                            errorElement: <RouteErrorBoundary />
                        },
                        { path: "*", element: <DossierDetail dossiers={dossiers} /> }
                    ]
                },
                { path: "*", element: <Navigate to="/dossier" replace /> }
            ]
        }
    ];
}
