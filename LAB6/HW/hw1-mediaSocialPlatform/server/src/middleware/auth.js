const BEARER = /^Bearer ([A-Za-z0-9._-]+)$/;

/**
 * Express middleware factory: verifies `Authorization: Bearer <Firebase ID
 * token>` and sets req.user. `resolveAuth` returns an object with
 * verifyIdToken (firebase-admin Auth) or null when auth is not configured.
 * The token itself is never logged.
 */
export function requireFirebaseUser(resolveAuth) {
    return async function verifyFirebaseToken(req, res, next) {
        const auth = await resolveAuth();
        if (!auth) return res.status(503).json({ error: "Authentication is not configured" });
        const match = BEARER.exec(req.get("authorization") ?? "");
        if (!match) return res.status(401).json({ error: "Missing bearer token" });
        let decoded;
        try {
            decoded = await auth.verifyIdToken(match[1]);
        } catch {
            return res.status(401).json({ error: "Invalid or expired token" });
        }
        const name = String(decoded.name ?? decoded.email?.split("@")[0] ?? "Member").trim().slice(0, 80) || "Member";
        req.user = { uid: decoded.uid, name };
        return next();
    };
}
