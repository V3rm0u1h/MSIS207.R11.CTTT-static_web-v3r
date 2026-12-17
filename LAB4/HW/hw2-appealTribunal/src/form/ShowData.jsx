import { useId } from "react";

/**
 * Sprint 2 contract (slide 25): semantic <dl> JSON inspector instead of an
 * unstructured JSON.stringify dump. Each key/value is a <dt>/<dd> pair (Rule 1:
 * no <div> row wrappers). Values are rendered as text (Rule 3).
 */
export default function ShowData({ data, title = "Submitted appeal" }) {
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
        throw new TypeError("ShowData needs a plain data object");
    }
    const headingId = useId();
    return (
        <section className="panel show-data" aria-labelledby={headingId}>
            <h3 id={headingId}>{title}</h3>
            <dl className="json-inspector">
                {Object.entries(data).map(([key, val]) => (
                    <DataRow key={key} name={key} value={val} />
                ))}
            </dl>
        </section>
    );
}

function DataRow({ name, value }) {
    return (
        <>
            <dt>{name}</dt>
            <dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd>
        </>
    );
}
