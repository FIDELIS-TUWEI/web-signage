import { AUTH_LIMITS } from "@signage/shared";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { connectDb } from "@/server/db/connect";
import { authenticate, LoginError } from "@/server/auth/login";
import { revokeSession } from "@/server/auth/sessions";
import { clientIp, userAgent } from "@/server/http/request";
import { logger } from "@/server/logger";

class LoginFailed extends CredentialsSignin {
  constructor(code: string) {
    super();
    this.code = code;
  }
}

/**
 * Auth.js handles the sign-in flow and the encrypted cookie. The cookie carries
 * only a server-side session id; every request re-validates it against MongoDB
 * (see server/auth/current-user.ts), giving revocation and idle timeout.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: AUTH_LIMITS.sessionMaxHours * 3600 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, totp: {} },
      async authorize(credentials, request) {
        await connectDb();
        try {
          const { userId, sessionId } = await authenticate(credentials, {
            ip: clientIp(request),
            userAgent: userAgent(request),
          });
          return { id: userId, sid: sessionId };
        } catch (err) {
          if (err instanceof LoginError) throw new LoginFailed(err.code);
          logger.error("login error", { err });
          throw new LoginFailed("invalid_credentials");
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sid = (user as { sid?: string }).sid;
        // Keep the cookie minimal — no name/email in the token.
        delete token.name;
        delete token.email;
        delete token.picture;
      }
      return token;
    },
    session({ session, token }) {
      return { ...session, sid: typeof token.sid === "string" ? token.sid : undefined };
    },
  },
  events: {
    async signOut(message) {
      const sid = "token" in message ? message.token?.sid : undefined;
      if (typeof sid === "string") {
        await connectDb();
        await revokeSession(sid);
      }
    },
  },
  logger: {
    error(error) {
      // CredentialsSignin is an expected outcome, not an error worth paging on.
      if ((error as { type?: string }).type === "CredentialsSignin") return;
      logger.error("authjs error", { err: error });
    },
  },
});
