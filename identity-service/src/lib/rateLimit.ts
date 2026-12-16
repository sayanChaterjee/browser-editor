/**
 * Better Auth limits requests itself in production (3 sign-ins per 10 s and 100 of anything else,
 * per path and IP). Behind the gateway it couldn't tell the users' IPs, so everyone shared one
 * count; and a campus shares one IP anyway. So the gateway passes on the real address, and the
 * paths a whole class hits at once get limits that fit one.
 */
export const rateLimit = {
  customRules: {
    // Google sign-in: no password to guess here
    '/sign-in/social': { window: 60, max: 600 },
    // Every page load, and the gateway's own session checks
    '/get-session': { window: 10, max: 1000 },
    '/callback/google': { window: 10, max: 600 },
  },
};

// Set by our gateway, the only caller (app.ts): the user's address, not the gateway's own
export const ipAddress = { ipAddressHeaders: ['x-client-ip'] };
