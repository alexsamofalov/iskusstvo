/** A signed-in person, as the API sees them: never their password hash. */
export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
  country: string | null;
  /** The avatar's file name under avatars/<id>/, or null. */
  avatar: string | null;
  hasPassword: boolean;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: User;
  }
}

/** An address as it is stored and looked up: trimmed, Unicode NFC, lowercased. */
export function normalizeEmail(email: string): string {
  return email.trim().normalize('NFC').toLowerCase();
}
