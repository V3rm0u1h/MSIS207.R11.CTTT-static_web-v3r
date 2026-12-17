import { NavLink, Outlet } from "react-router";
import { assertNavEntries } from "../data/dossiers.js";

// Active styling comes from the router's match state, never local state.
const linkClass = ({ isActive }) => (isActive ? "active-link" : "link");

/**
 * Sprint 1 contract (slide 23, PeopleLayout): a frame with a NavLink sidebar
 * built from the single `dossiers` source and the child route in <Outlet />.
 * Rule 1: the contract's generic frame element is a <section>; the content
 * area is a <section> because the app already mounts inside <main id="root">.
 */
export default function DossierLayout({ dossiers }) {
    const records = assertNavEntries(dossiers);
    return (
        <section className="dossier-frame" aria-label="Fair-play tribunal">
            <header className="dossier-header">
                <h1>Esports Fair-Play Appeal Tribunal</h1>
                <p>Himass &amp; TanVuu case study — fictional coursework data.</p>
            </header>
            <nav className="sidebar" aria-label="Player dossiers">
                <ul>
                    <li>
                        {/* `end`: active only on /dossier itself, not on /dossier/:playerID. */}
                        <NavLink to="/dossier" end className={linkClass}>
                            All cases
                        </NavLink>
                    </li>
                    {records.map((p) => (
                        <li key={p.playerID}>
                            <NavLink to={`/dossier/${p.playerID}`} className={linkClass}>
                                {p.handle}
                            </NavLink>
                        </li>
                    ))}
                </ul>
            </nav>
            {/* Render layout frame wrapping child routes */}
            <section className="content-area" aria-label="Dossier">
                <Outlet />
            </section>
        </section>
    );
}
