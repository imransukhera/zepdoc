import { graphqlRequest } from "@/core/graphql-client";
import type { EnvelopeRecipient, EnvelopeStatus, EnvelopeSummary } from "@/types/api";

const ENVELOPE_FIELDS = `
  id title subject message status signingMode
  configurationVersion structuralVersion issuedConfigurationVersion currentRevisionId
  workingConfigurationDiffersFromIssuedRevision
  expiresAt createdAt updatedAt
`;

export interface EnvelopeListResult {
  items: Array<Pick<EnvelopeSummary, "id" | "title" | "status" | "createdAt" | "currentRevisionId"> & {
    recipients: Array<Pick<EnvelopeRecipient, "id" | "name" | "email" | "role" | "status">>;
  }>;
  totalCount: number | null;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

export const envelopeService = {
  async list(input: {
    first?: number;
    after?: string;
    status?: EnvelopeStatus;
    statuses?: EnvelopeStatus[];
    search?: string;
    sort?: "NEWEST" | "OLDEST";
    createdFrom?: string;
    createdBefore?: string;
    includeTotal?: boolean;
  } = {}, signal?: AbortSignal): Promise<EnvelopeListResult> {
    const result = await graphqlRequest<{ myEnvelopes: EnvelopeListResult }>(
      `query MyEnvelopes($first: Int, $after: String, $status: EnvelopeStatus, $statuses: [EnvelopeStatus!], $search: String, $sort: EnvelopeSort, $createdFrom: String, $createdBefore: String, $includeTotal: Boolean!) {
        myEnvelopes(first: $first, after: $after, status: $status, statuses: $statuses, search: $search, sort: $sort, createdFrom: $createdFrom, createdBefore: $createdBefore, includeTotal: $includeTotal) {
          items {
            id title status createdAt currentRevisionId
            recipients { id name email role status }
          }
          pageInfo { hasNextPage endCursor }
          totalCount @include(if: $includeTotal)
        }
      }`,
      { variables: { ...input, includeTotal: input.includeTotal ?? false }, operationName: "MyEnvelopes", signal },
    );
    return { ...result.myEnvelopes, totalCount: result.myEnvelopes.totalCount ?? null };
  },

  async create(input: {
    title: string;
    subject: string;
    message?: string | null;
    signingMode?: "SEQUENTIAL" | "PARALLEL";
  }, idempotencyKey: string): Promise<EnvelopeSummary> {
    const result = await graphqlRequest<{ createEnvelope: EnvelopeSummary }>(
      `mutation CreateEnvelope($input: CreateEnvelopeInput!, $idempotencyKey: String!) {
        createEnvelope(input: $input, idempotencyKey: $idempotencyKey) { ${ENVELOPE_FIELDS} }
      }`,
      {
        variables: { input, idempotencyKey },
        idempotencyKey,
        operationName: "CreateEnvelope",
      },
    );
    return result.createEnvelope;
  },
};
