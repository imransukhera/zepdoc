import { graphqlRequest } from "@/core/graphql-client";
import type { UserProfile } from "@/types/api";
import type { AdminAccess, AdminEvent, AdminIdentity, AdminPage, AdminSession, AdminUser, PageInput, SessionsInput, UsersInput } from "./admin-contract";
import type { AdminAuditFilters, AdminAuditPage, AdminAuditSummary, AdminAuditWindow } from "./admin-contract";

const userFields = "id firstName lastName email avatarUrl role status emailVerifiedAt lastLoginAt createdAt updatedAt providers activeSessionCount";
const pageFields = "total page pageSize hasNextPage";
const sessionFields = "id user { id firstName lastName email } browser operatingSystem maskedIp status createdAt expiresAt revokedAt";
const profileFields = "id firstName lastName email avatarUrl role status emailVerifiedAt lastLoginAt createdAt updatedAt";
const auditFields = `pageInfo { endCursor hasNextPage }
  items { id category eventType title outcome createdAt actorType actorUserId actorRecipientId targetUserId
    entityType entityId envelopeId envelopeRevisionId templateId provider platform }`;

export const adminApi = {
  async auditLog(input: AdminAuditFilters, signal: AbortSignal, userId?: string, global = false) {
    if (global) {
      return (await graphqlRequest<{ adminAuditLogs: AdminAuditPage }>(
        `query AdminAuditLogs($userId: ID, $input: AdminAuditFilters) {
          adminAuditLogs(userId: $userId, input: $input) { ${auditFields} }
        }`, { signal, variables: { userId, input } },
      )).adminAuditLogs;
    }
    return (await graphqlRequest<{ adminUserActivity: AdminAuditPage }>(
      `query AdminUserActivity($userId: ID!, $input: AdminAuditFilters) {
        adminUserActivity(userId: $userId, input: $input) { ${auditFields} }
      }`, { signal, variables: { userId, input } },
    )).adminUserActivity;
  },
  async auditSummary(userId: string, input: AdminAuditWindow, signal: AbortSignal) {
    return (await graphqlRequest<{ adminUserActivitySummary: AdminAuditSummary }>(
      `query AdminUserActivitySummary($userId: ID!, $input: AdminAuditWindow) {
        adminUserActivitySummary(userId: $userId, input: $input) {
          total successfulLogins failedLogins security identities sessions envelopes
        }
      }`, { signal, variables: { userId, input } },
    )).adminUserActivitySummary;
  },
  async profile(signal: AbortSignal) {
    return (await graphqlRequest<{ adminProfile: UserProfile }>(
      `query AdminProfile { adminProfile { ${profileFields} } }`, { signal },
    )).adminProfile;
  },
  async updateProfile(input: { firstName: string; lastName: string | null; avatarUrl: string | null }) {
    return (await graphqlRequest<{ updateAdminProfile: UserProfile }>(
      `mutation UpdateAdminProfile($input: UpdateUserProfileInput!) {
        updateAdminProfile(input: $input) { ${profileFields} }
      }`, { variables: { input } },
    )).updateAdminProfile;
  },
  async access(signal: AbortSignal) {
    const result = await graphqlRequest<{ adminAccess: AdminAccess }>(
      "query AdminAccess { adminAccess { userId role canReadAudit } }", { signal },
    );
    return result.adminAccess;
  },
  async users(input: UsersInput, signal: AbortSignal) {
    const result = await graphqlRequest<{ adminUsers: AdminPage<AdminUser> }>(
      `query AdminUsers($input: AdminUsersInput) { adminUsers(input: $input) { ${pageFields} items { ${userFields} } } }`,
      { signal, variables: { input } },
    );
    return result.adminUsers;
  },
  async user(userId: string, signal: AbortSignal) {
    const result = await graphqlRequest<{ adminUser: AdminUser }>(
      `query AdminUser($userId: ID!) { adminUser(userId: $userId) { ${userFields} } }`, { signal, variables: { userId } },
    );
    return result.adminUser;
  },
  async sessions(input: SessionsInput, signal: AbortSignal, userId?: string) {
    if (userId) {
      const result = await graphqlRequest<{ adminUserSessions: AdminPage<AdminSession> }>(
        `query AdminUserSessions($userId: ID!, $input: AdminSessionsInput) {
          adminUserSessions(userId: $userId, input: $input) { ${pageFields} items { ${sessionFields} } }
        }`, { signal, variables: { userId, input } },
      );
      return result.adminUserSessions;
    }
    const result = await graphqlRequest<{ adminSessions: AdminPage<AdminSession> }>(
      `query AdminSessions($input: AdminSessionsInput) { adminSessions(input: $input) { ${pageFields} items { ${sessionFields} } } }`,
      { signal, variables: { input } },
    );
    return result.adminSessions;
  },
  async identities(userId: string, input: PageInput, signal: AbortSignal) {
    const result = await graphqlRequest<{ adminUserAuthIdentities: AdminPage<AdminIdentity> }>(
      `query AdminIdentities($userId: ID!, $input: AdminPageInput) {
        adminUserAuthIdentities(userId: $userId, input: $input) { ${pageFields} items { id provider linkedAt updatedAt } }
      }`, { signal, variables: { userId, input } },
    );
    return result.adminUserAuthIdentities;
  },
  async activity(input: PageInput, signal: AbortSignal, userId?: string) {
    const result = await graphqlRequest<{ adminActivity: AdminPage<AdminEvent> }>(
      `query AdminActivity($input: AdminPageInput, $userId: ID) {
        adminActivity(input: $input, userId: $userId) { ${pageFields} items { id actorId targetUserId action createdAt } }
      }`, { signal, variables: { input, userId } },
    );
    return result.adminActivity;
  },
};
