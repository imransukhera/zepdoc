export const adminQueryRoot = ["admin"] as const;

export const roles = ["USER", "ADMIN", "SUPER_ADMIN"] as const;
export const accountStatuses = ["ACTIVE", "SUSPENDED", "DEACTIVATED"] as const;
export const sessionStatuses = ["ACTIVE", "EXPIRED", "REVOKED"] as const;
export const verificationOptions = ["VERIFIED", "UNVERIFIED"] as const;
export const userSorts = ["NEWEST", "OLDEST", "NAME", "LAST_LOGIN"] as const;

export type Role = typeof roles[number];
export type AccountStatus = typeof accountStatuses[number];
export type SessionStatus = typeof sessionStatuses[number];
export type Provider = "LOCAL" | "GOOGLE" | "GITHUB" | "MICROSOFT" | "COGNITO";

export interface AdminPerson { id: string; firstName: string; lastName: string | null; email: string }

export interface AdminUser extends AdminPerson {
  avatarUrl: string | null;
  role: Role;
  status: AccountStatus;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  providers: Provider[];
  activeSessionCount: number;
}

export interface AdminSession {
  id: string;
  user: AdminPerson;
  browser: string | null;
  operatingSystem: string | null;
  maskedIp: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: SessionStatus;
}

export interface AdminIdentity { id: string; provider: Provider; linkedAt: string; updatedAt: string }
export interface AdminEvent { id: string; action: string; actorId: string | null; targetUserId: string | null; createdAt: string }
export interface AdminAccess { userId: string; role: Exclude<Role, "USER">; canReadAudit: boolean }
export interface AdminPage<T> { items: T[]; total: number; page: number; pageSize: number; hasNextPage: boolean }
export interface PageInput { page: number; pageSize?: number }
export interface UsersInput extends PageInput {
  search?: string;
  role?: Role;
  status?: AccountStatus;
  verification?: typeof verificationOptions[number];
  sort?: typeof userSorts[number];
  createdFrom?: string;
  createdThrough?: string;
}
export interface SessionsInput extends PageInput { search?: string; status?: SessionStatus }

export const auditCategories = [
  "AUTHENTICATION", "SECURITY", "IDENTITY", "SESSION", "ENVELOPE", "DOCUMENT",
  "SIGNING", "TEMPLATE", "CONTACT", "FINALIZATION", "EMAIL", "ADMINISTRATION",
] as const;
export interface AdminAuditWindow { from?: string; to?: string }
export interface AdminAuditFilters extends AdminAuditWindow {
  after?: string;
  category?: typeof auditCategories[number];
  eventType?: string;
  outcome?: "SUCCESS" | "FAILURE";
  relationship?: "ACTOR" | "TARGET";
}
export interface AdminRecordedActivity {
  id: string;
  category: typeof auditCategories[number];
  eventType: string;
  title: string;
  outcome: "SUCCESS" | "FAILURE";
  createdAt: string;
  actorType: string;
  actorUserId: string | null;
  actorRecipientId: string | null;
  targetUserId: string | null;
  entityType: string | null;
  entityId: string | null;
  envelopeId: string | null;
  envelopeRevisionId: string | null;
  templateId: string | null;
  provider: Provider | null;
  platform: string | null;
}
export interface AdminAuditPage {
  items: AdminRecordedActivity[];
  pageInfo: { endCursor: string | null; hasNextPage: boolean };
}
export interface AdminAuditSummary {
  total: number;
  successfulLogins: number;
  failedLogins: number;
  security: number;
  identities: number;
  sessions: number;
  envelopes: number;
}
