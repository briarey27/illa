import { OAuth2Client } from "google-auth-library";

import { type GoogleTokenVerifier, type VerifiedGoogleUser } from "./telegram-auth.js";

export function createGoogleTokenVerifier(
  clientId: string | undefined
): GoogleTokenVerifier | undefined {
  if (!clientId) {
    return undefined;
  }

  const client = new OAuth2Client(clientId);

  return {
    async verifyIdToken(idToken: string): Promise<VerifiedGoogleUser | null> {
      try {
        const ticket = await client.verifyIdToken({
          audience: clientId,
          idToken
        });
        const payload = ticket.getPayload();

        if (!payload?.sub) {
          return null;
        }

        return {
          email: payload.email ?? null,
          emailVerified: payload.email_verified ?? false,
          firstName: payload.name ?? null,
          googleSubject: payload.sub
        };
      } catch {
        return null;
      }
    }
  };
}
