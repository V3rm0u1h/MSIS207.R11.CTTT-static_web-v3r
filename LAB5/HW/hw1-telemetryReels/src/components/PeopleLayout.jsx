// Shared dashboard shell: a landmark header and main, no wrapper element
// (Rule 1). Theme and immersive view live on <html> (see AppProvider), so
// switching them never re-mounts this tree.
export default function PeopleLayout({ title, subtitle, actions, children }) {
    return (
        <>
            <header className="app-header">
                <hgroup className="app-header__titles">
                    <h1>{title}</h1>
                    {subtitle && <p>{subtitle}</p>}
                </hgroup>
                {actions}
            </header>
            <main className="app-main">{children}</main>
        </>
    );
}
