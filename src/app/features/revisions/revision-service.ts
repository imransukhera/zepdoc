import { graphqlRequest } from "@/core/graphql-client";
import type { EnvelopeValidation } from "@/types/api";

export interface RevisionSummary {
  id: string;
  revisionNumber: number;
  configurationVersion: number;
  issuedAt: string;
  contentHash: string;
  snapshotHash: string;
  createdById: string;
  workflowStatus: string;
  isCurrent: boolean;
}

export interface RevisionDetail extends RevisionSummary {
  envelopeId: string;
  reason: string | null;
  recipients: Array<{
    id: string;
    recipientId: string;
    name: string;
    email: string;
    role: string;
    signingOrder: number;
    status: string;
    invitationEmailStatus: "NOT_SENT" | "WAITING" | "QUEUED" | "SENDING" | "ACCEPTED" | "RETRY_SCHEDULED" | "FAILED" | "SUPPRESSED" | "REVOKED" | "SENT";
    invitationEmailRetryAt: string | null;
    invitationEmailAcceptedAt: string | null;
    invitedAt: string | null;
    viewedAt: string | null;
    completedAt: string | null;
    declinedAt: string | null;
  }>;
}

export interface CreatorSigningPreview {
  revisionId: string;
  revisionNumber: number;
  sourceAssetId: string | null;
  envelopeStatus: string;
  recipients: Array<{
    recipientId: string;
    name: string;
    role: string;
    status: string;
    completedAt: string | null;
  }>;
  fields: Array<{
    fieldId: string;
    recipientId: string;
    type: string;
    label: string | null;
    pageNumber: number;
    x: number;
    y: number;
    width: number;
    height: number;
    required: boolean;
    configuration: Record<string, unknown> | null;
    radioGroupId: string | null;
    value: unknown | null;
    submittedAt: string | null;
    signatureMethod: "TYPED" | "DRAWN" | "UPLOADED" | null;
    signatureText: string | null;
    signatureStyleId: string | null;
    signaturePreviewUrl: string | null;
  }>;
}

export function invitationStatusLabel(status: RevisionDetail["recipients"][number]["invitationEmailStatus"]) {
  const labels = {
    NOT_SENT: "Not queued",
    WAITING: "Waiting for signing order",
    QUEUED: "Queued",
    SENDING: "Processing",
    ACCEPTED: "Accepted by email provider",
    SENT: "Sent to email provider",
    RETRY_SCHEDULED: "Retry scheduled",
    FAILED: "Failed",
    SUPPRESSED: "Suppressed",
    REVOKED: "Revoked",
  };
  return labels[status] ?? status;
}

export const revisionService = {
  async creatorSigningPreview(envelopeId: string, revisionId: string): Promise<CreatorSigningPreview> {
    const result = await graphqlRequest<{ creatorSigningPreview: CreatorSigningPreview }>(
      `query CreatorSigningPreview($envelopeId: ID!, $revisionId: ID!) {
        creatorSigningPreview(envelopeId: $envelopeId, revisionId: $revisionId) {
          revisionId revisionNumber sourceAssetId envelopeStatus
          recipients { recipientId name role status completedAt }
          fields {
            fieldId recipientId type label pageNumber x y width height required
            configuration radioGroupId value submittedAt signatureMethod signatureText
            signatureStyleId signaturePreviewUrl
          }
        }
      }`,
      { variables: { envelopeId, revisionId }, operationName: "CreatorSigningPreview" },
    );
    return result.creatorSigningPreview;
  },

  async list(envelopeId: string, first = 20, after?: string) {
    const result = await graphqlRequest<{
      envelopeRevisions: {
        items: RevisionSummary[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    }>(
      `query EnvelopeRevisions($envelopeId: ID!, $first: Int, $after: String) {
        envelopeRevisions(envelopeId: $envelopeId, first: $first, after: $after) {
          items {
            id revisionNumber configurationVersion issuedAt contentHash snapshotHash
            createdById workflowStatus isCurrent
          }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { variables: { envelopeId, first, after }, operationName: "EnvelopeRevisions" },
    );
    return result.envelopeRevisions;
  },

  async get(envelopeId: string, revisionId: string, signal?: AbortSignal) {
    const result = await graphqlRequest<{ envelopeRevision: RevisionDetail }>(
      `query EnvelopeRevision($envelopeId: ID!, $revisionId: ID!) {
        envelopeRevision(envelopeId: $envelopeId, revisionId: $revisionId) {
          id envelopeId revisionNumber configurationVersion issuedAt reason contentHash
          snapshotHash workflowStatus
          recipients {
            id recipientId name email role signingOrder status
            invitationEmailStatus invitationEmailAcceptedAt invitationEmailRetryAt
            invitedAt viewedAt completedAt declinedAt
          }
        }
      }`,
      { variables: { envelopeId, revisionId }, operationName: "EnvelopeRevision", signal },
    );
    return result.envelopeRevision;
  },

  async resend(envelopeId: string, recipientId: string, idempotencyKey: string) {
    const result = await graphqlRequest<{ resendInvitation: { revisionId: string; status: string } }>(
      `mutation ResendInvitation($envelopeId: ID!, $recipientId: ID!, $idempotencyKey: String!) {
        resendInvitation(envelopeId: $envelopeId, recipientId: $recipientId, idempotencyKey: $idempotencyKey) {
          revisionId status
        }
      }`,
      {
        variables: { envelopeId, recipientId, idempotencyKey },
        idempotencyKey,
        operationName: "ResendInvitation",
      },
    );
    return result.resendInvitation;
  },

  async reissue(
    envelopeId: string,
    input: {
      expectedConfigurationVersion: number;
      expectedCurrentRevisionId: string;
      reason: string;
      confirmReissue: true;
    },
    idempotencyKey: string,
  ) {
    const result = await graphqlRequest<{ reissueEnvelope: { revisionId: string; revisionNumber: number } }>(
      `mutation ReissueEnvelope($envelopeId: ID!, $input: ReissueEnvelopeInput!, $idempotencyKey: String!) {
        reissueEnvelope(envelopeId: $envelopeId, input: $input, idempotencyKey: $idempotencyKey) {
          revisionId revisionNumber
        }
      }`,
      {
        variables: { envelopeId, input, idempotencyKey },
        idempotencyKey,
        operationName: "ReissueEnvelope",
      },
    );
    return result.reissueEnvelope;
  },

  async void(
    envelopeId: string,
    expectedCurrentRevisionId: string,
    reason: string,
    idempotencyKey: string,
  ) {
    const result = await graphqlRequest<{ voidEnvelope: { revisionId: string; status: string } }>(
      `mutation VoidEnvelope($envelopeId: ID!, $input: VoidEnvelopeInput!, $idempotencyKey: String!) {
        voidEnvelope(envelopeId: $envelopeId, input: $input, idempotencyKey: $idempotencyKey) {
          revisionId status
        }
      }`,
      {
        variables: {
          envelopeId,
          input: { expectedCurrentRevisionId, reason },
          idempotencyKey,
        },
        idempotencyKey,
        operationName: "VoidEnvelope",
      },
    );
    return result.voidEnvelope;
  },
};

export type { EnvelopeValidation };
