import { graphqlRequest } from "@/core/graphql-client";

export interface EnvelopeActivityItem {
  id: string;
  envelopeId: string;
  eventType: string;
  actorType: string;
  actorName: string;
  createdAt: string;
  revisionId: string | null;
  revisionNumber: number | null;
  recipientId: string | null;
  recipientName: string | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, string | number | boolean>;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface EnvelopeActivityPage {
  items: EnvelopeActivityItem[];
  pageInfo: {
    hasNextPage: boolean;
    endCursor: string | null;
  };
}

export const activityService = {
  async listEnvelopeActivity(envelopeId: string, after: string | null, signal?: AbortSignal): Promise<EnvelopeActivityPage> {
    const result = await graphqlRequest<{ envelopeActivity: EnvelopeActivityPage }>(
      `query EnvelopeActivity($envelopeId: ID!, $first: Int!, $after: String) {
        envelopeActivity(envelopeId: $envelopeId, first: $first, after: $after) {
          items {
            id envelopeId eventType actorType actorName createdAt revisionId revisionNumber
            recipientId recipientName entityType entityId metadata ipAddress userAgent
          }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      {
        variables: { envelopeId, first: 20, after },
        operationName: "EnvelopeActivity", signal,
      },
    );
    return result.envelopeActivity;
  },
};
