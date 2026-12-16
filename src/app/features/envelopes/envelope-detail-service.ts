import { graphqlRequest } from "@/core/graphql-client";
import type {
  EnvelopeDetail,
  EnvelopeValidation,
} from "@/types/api";

const FIELD_FIELDS = `
  id envelopeId documentId recipientId type label placeholder
  pageNumber x y width height required readOnly valueSource
  configuration radioGroupId createdAt updatedAt
`;

const RECIPIENT_FIELDS = `
  id envelopeId name email phone company jobTitle role signingOrder colorIndex status
  viewedAt signedAt declinedAt createdAt updatedAt
`;

const DOCUMENT_FIELDS = `
  id envelopeId sourceAssetId name pageCount
  sourceAsset { id originalFilename mimeType sizeBytes checksum verifiedAt }
  fields { ${FIELD_FIELDS} }
  createdAt updatedAt
`;

const ENVELOPE_FIELDS = `
  id creatorId title subject message status signingMode configurationVersion structuralVersion
  issuedConfigurationVersion currentRevisionId workingConfigurationDiffersFromIssuedRevision
  expiresAt sentAt completedAt voidedAt createdAt updatedAt
  document { ${DOCUMENT_FIELDS} }
  recipients { ${RECIPIENT_FIELDS} }
`;

export const envelopeDetailService = {
  async get(id: string, signal?: AbortSignal): Promise<EnvelopeDetail> {
    const result = await graphqlRequest<{ envelope: EnvelopeDetail }>(
      `query EnvelopeDetail($id: ID!) {
        envelope(id: $id) { ${ENVELOPE_FIELDS} }
      }`,
      { variables: { id }, operationName: "EnvelopeDetail", signal },
    );
    return result.envelope;
  },

  async update(
    id: string,
    input: {
      title?: string;
      subject?: string;
      message?: string | null;
      signingMode?: "SEQUENTIAL" | "PARALLEL";
      expiresAt?: string | null;
      expectedConfigurationVersion?: number;
    },
  ): Promise<EnvelopeDetail> {
    const result = await graphqlRequest<{ updateEnvelope: EnvelopeDetail }>(
      `mutation UpdateEnvelope($id: ID!, $input: UpdateEnvelopeInput!) {
        updateEnvelope(id: $id, input: $input) { ${ENVELOPE_FIELDS} }
      }`,
      { variables: { id, input }, operationName: "UpdateEnvelope" },
    );
    return result.updateEnvelope;
  },

  async validate(id: string): Promise<EnvelopeValidation> {
    const result = await graphqlRequest<{ validateEnvelope: EnvelopeValidation }>(
      `mutation ValidateEnvelope($envelopeId: ID!) {
        validateEnvelope(envelopeId: $envelopeId) {
          valid configurationVersion structuralVersion
          errors { code message recipientId fieldId }
          warnings { code message recipientId fieldId }
        }
      }`,
      { variables: { envelopeId: id }, operationName: "ValidateEnvelope" },
    );
    return result.validateEnvelope;
  },

  async send(id: string, version: number, idempotencyKey: string) {
    const result = await graphqlRequest<{
      sendEnvelope: {
        success: boolean;
        envelopeId: string;
        revisionId: string;
        revisionNumber: number;
        status: string;
        configurationVersion: number;
        invitationStatus: string;
        eligibleRecipientCount: number;
        issuedAt: string;
      };
    }>(
      `mutation SendEnvelope($envelopeId: ID!, $input: SendEnvelopeInput!, $idempotencyKey: String!) {
        sendEnvelope(envelopeId: $envelopeId, input: $input, idempotencyKey: $idempotencyKey) {
          success envelopeId revisionId revisionNumber status configurationVersion
          invitationStatus eligibleRecipientCount issuedAt
        }
      }`,
      {
        variables: {
          envelopeId: id,
          input: { expectedConfigurationVersion: version },
          idempotencyKey,
        },
        idempotencyKey,
        operationName: "SendEnvelope",
      },
    );
    return result.sendEnvelope;
  },

  async delete(id: string): Promise<boolean> {
    const result = await graphqlRequest<{ deleteEnvelope: boolean }>(
      "mutation DeleteEnvelope($id: ID!) { deleteEnvelope(id: $id) }",
      { variables: { id }, operationName: "DeleteEnvelope" },
    );
    return result.deleteEnvelope;
  },
};
