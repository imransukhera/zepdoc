import { graphqlRequest } from "@/core/graphql-client";
import type { UserProfile } from "@/types/api";

const PROFILE_FIELDS = `
  id email firstName lastName avatarUrl role status
  emailVerifiedAt lastLoginAt createdAt updatedAt
`;

export const userService = {
  async getMyProfile(): Promise<UserProfile> {
    const result = await graphqlRequest<{ me: UserProfile }>(
      `query Me { me { ${PROFILE_FIELDS} } }`,
    );
    return result.me;
  },

  async updateMyProfile(input: {
    firstName: string;
    lastName: string | null;
    avatarUrl: string | null;
  }): Promise<UserProfile> {
    const result = await graphqlRequest<{ updateMyProfile: UserProfile }>(
      `mutation UpdateMyProfile($input: UpdateUserProfileInput!) {
        updateMyProfile(input: $input) { ${PROFILE_FIELDS} }
      }`,
      { variables: { input } },
    );
    return result.updateMyProfile;
  },
};
