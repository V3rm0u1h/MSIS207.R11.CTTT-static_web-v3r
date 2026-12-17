import { useSyncExternalStore } from "react";
import ConsentDialog from "./ConsentDialog";
import { getConsentSnapshot, settleConsent, subscribeConsent } from "../mcp/consentStore";

// Renders the head of the consent queue. Keyed by request id, so each request
// gets a fresh dialog (focus on Cancel, settled flag reset).
export default function ConsentHost() {
    const request = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => null);
    if (!request) return null;
    return <ConsentDialog key={request.id} request={request} onResolve={(ok) => settleConsent(request.id, ok)} />;
}
