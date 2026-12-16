import { graphqlRequest } from "@/core/graphql-client";
import type { EnvelopeRecipient, RecipientRole } from "@/types/api";

const RECIPIENT_FIELDS = `
  id envelopeId name email phone company jobTitle role signingOrder colorIndex status
  viewedAt signedAt declinedAt createdAt updatedAt
`;

export const recipientService = {
  async list(envelopeId: string): Promise<EnvelopeRecipient[]> {
    const result = await graphqlRequest<{ recipients: EnvelopeRecipient[] }>(
      `query EnvelopeRecipients($envelopeId: ID!) {
        recipients(envelopeId: $envelopeId) { ${RECIPIENT_FIELDS} }
      }`,
      { variables: { envelopeId }, operationName: "EnvelopeRecipients" },
    );
    return result.recipients;
  },

  async add(
    envelopeId: string,
    input: { name: string; email: string; role: RecipientRole; colorIndex?: number },
    idempotencyKey: string,
  ) {
    const result = await graphqlRequest<{
      addRecipient: { recipient: EnvelopeRecipient | null; configurationVersion: number };
    }>(
      `mutation AddRecipient($envelopeId: ID!, $input: AddRecipientInput!, $idempotencyKey: String!) {
        addRecipient(envelopeId: $envelopeId, input: $input, idempotencyKey: $idempotencyKey) {
          recipient { ${RECIPIENT_FIELDS} } configurationVersion
        }
      }`,
      {
        variables: { envelopeId, input, idempotencyKey },
        idempotencyKey,
        operationName: "AddRecipient",
      },
    );
    return result.addRecipient;
  },

  async update(
    envelopeId: string,
    recipientId: string,
    input: { name?: string; email?: string; role?: RecipientRole; colorIndex?: number; expectedConfigurationVersion?: number; clearAssignedFields?: boolean },
  ) {
    const result = await graphqlRequest<{
      updateRecipient: { recipient: EnvelopeRecipient | null; configurationVersion: number };
    }>(
      `mutation UpdateRecipient($envelopeId: ID!, $recipientId: ID!, $input: UpdateRecipientInput!) {
        updateRecipient(envelopeId: $envelopeId, recipientId: $recipientId, input: $input) {
          recipient { ${RECIPIENT_FIELDS} } configurationVersion
        }
      }`,
      { variables: { envelopeId, recipientId, input }, operationName: "UpdateRecipient" },
    );
    return result.updateRecipient;
  },

  async remove(envelopeId: string, recipientId: string, clearAssignedFields: boolean) {
    const result = await graphqlRequest<{
      removeRecipient: { recipient: EnvelopeRecipient | null; configurationVersion: number };
    }>(
      `mutation RemoveRecipient($envelopeId: ID!, $recipientId: ID!, $input: RemoveRecipientInput) {
        removeRecipient(envelopeId: $envelopeId, recipientId: $recipientId, input: $input) {
          recipient { ${RECIPIENT_FIELDS} } configurationVersion
        }
      }`,
      {
        variables: { envelopeId, recipientId, input: { clearAssignedFields } },
        operationName: "RemoveRecipient",
      },
    );
    return result.removeRecipient;
  },

  async updateOrder(
    envelopeId: string,
    recipientIds: string[],
    signingMode: "SEQUENTIAL" | "PARALLEL",
    expectedConfigurationVersion: number,
  ) {
    const result = await graphqlRequest<{
      updateSigningOrder: {
        signingMode: "SEQUENTIAL" | "PARALLEL";
        configurationVersion: number;
        recipients: EnvelopeRecipient[];
      };
    }>(
      `mutation UpdateSigningOrder($envelopeId: ID!, $input: UpdateSigningOrderInput!) {
        updateSigningOrder(envelopeId: $envelopeId, input: $input) {
          signingMode configurationVersion recipients { ${RECIPIENT_FIELDS} }
        }
      }`,
      {
        variables: {
          envelopeId,
          input: { signingMode, recipientIds, expectedConfigurationVersion },
        },
        operationName: "UpdateSigningOrder",
      },
    );
    return result.updateSigningOrder;
  },
};
