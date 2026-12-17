import { Fragment, memo } from "react";
import { describeTelemetry } from "../lib/telemetry";

// Recoil Telemetry HUD overlay. A real <dl>, so screen readers get each
// metric as a name/value pair; status is spelled out in text, not colour only.
function TelemetryHud({ telemetry, isDemo = true, labelledBy }) {
    const metrics = describeTelemetry(telemetry);

    return (
        <aside className="telemetry-hud" aria-labelledby={labelledBy}>
            <h3 id={labelledBy} className="telemetry-hud__title">
                Recoil telemetry{isDemo ? " (sample values)" : ""}
            </h3>
            <dl className="telemetry-hud__list">
                {metrics.map((metric) => (
                    <Fragment key={metric.key}>
                        <dt>{metric.label}</dt>
                        <dd data-status={metric.status}>
                            <data value={telemetry[metric.key]}>{metric.value}</data>
                            <small> {metric.statusText}</small>
                        </dd>
                    </Fragment>
                ))}
            </dl>
        </aside>
    );
}

export default memo(TelemetryHud);
