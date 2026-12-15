import { SignJWT, jwtVerify } from "jose";
import config from "../config";
import { TokenAudience } from "./enum";

export interface AccessTokenClaims {
  subjectId: string;
  sessionId: string;
  role: string;
}

export interface PendingTokenClaims {
  subjectId: string;
  tokenId: string;
}

// Short-lived access tokens (HS256, 10 min). The session they name is also
// checked in the database on every API request (auth.requireMember). Free
// of database modules so src/proxy.ts can use it for page guards.
class Token {
  public createAccessToken(audience: TokenAudience, { subjectId, sessionId, role }: AccessTokenClaims) {
    return new SignJWT({ sid: sessionId, role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(subjectId)
      .setAudience(audience)
      .setIssuer(config.jwt.issuer)
      .setIssuedAt()
      .setExpirationTime(`${config.jwt.accessTokenSeconds}s`)
      .sign(config.jwt.secret);
  }

  // The claims of a valid, unexpired token of this kind, or null.
  // `allowExpiredForMs` accepts a token that expired up to that long ago
  // (sign-out still finds the session behind an expired token).
  public async verifyAccessToken(
    audience: TokenAudience,
    token: string | undefined,
    allowExpiredForMs = 0,
  ): Promise<AccessTokenClaims | null> {
    if (!token) return null;
    const result = await jwtVerify(token, config.jwt.secret, {
      algorithms: ["HS256"],
      audience,
      issuer: config.jwt.issuer,
      clockTolerance: Math.floor(allowExpiredForMs / 1000),
    }).catch(() => null);
    const payload = result?.payload;
    if (!payload?.sub || typeof payload.sid !== "string" || typeof payload.role !== "string") return null;
    return { subjectId: payload.sub, sessionId: payload.sid, role: payload.role };
  }

  // Between the password and the code (D28). It carries no session and no
  // role, so even with the wrong audience check it could never pass as an
  // access token. `tokenId` names its record in pending_sign_ins.
  public createPendingToken(audience: TokenAudience, { subjectId, tokenId }: PendingTokenClaims, lifetimeSeconds: number) {
    return new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(subjectId)
      .setJti(tokenId)
      .setAudience(audience)
      .setIssuer(config.jwt.issuer)
      .setIssuedAt()
      .setExpirationTime(`${lifetimeSeconds}s`)
      .sign(config.jwt.secret);
  }

  public async verifyPendingToken(audience: TokenAudience, value: string | undefined): Promise<PendingTokenClaims | null> {
    if (!value) return null;
    const result = await jwtVerify(value, config.jwt.secret, {
      algorithms: ["HS256"],
      audience,
      issuer: config.jwt.issuer,
    }).catch(() => null);
    const payload = result?.payload;
    if (!payload?.sub || !payload.jti) return null;
    return { subjectId: payload.sub, tokenId: payload.jti };
  }
}

export const token = new Token();
