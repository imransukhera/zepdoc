import { graphqlRequest } from "@/core/graphql-client";
import type { EnvelopeDocument } from "@/types/api";

const DOCUMENT_FIELDS = `
  id envelopeId sourceAssetId name pageCount
  sourceAsset { id originalFilename mimeType sizeBytes checksum verifiedAt }
  fields {
    id envelopeId documentId recipientId type label placeholder
    pageNumber x y width height required readOnly valueSource configuration
    radioGroupId createdAt updatedAt
  }
  createdAt updatedAt
`;

export const documentService = {
  async add(envelopeId: string, assetId: string, name: string, idempotencyKey: string) {
    const result = await graphqlRequest<{
      addDocument: { document: EnvelopeDocument | null; configurationVersion: number };
    }>(
      `mutation AddDocument($envelopeId: ID!, $input: AddDocumentInput!, $idempotencyKey: String!) {
        addDocument(envelopeId: $envelopeId, input: $input, idempotencyKey: $idempotencyKey) {
          document { ${DOCUMENT_FIELDS} } configurationVersion
        }
      }`,
      {
        variables: { envelopeId, input: { assetId, name }, idempotencyKey },
        idempotencyKey,
        operationName: "AddDocument",
      },
    );
    return result.addDocument;
  },

  async rename(envelopeId: string, name: string) {
    const result = await graphqlRequest<{
      updateDocument: { document: EnvelopeDocument | null; configurationVersion: number };
    }>(
      `mutation UpdateDocument($envelopeId: ID!, $input: UpdateDocumentInput!) {
        updateDocument(envelopeId: $envelopeId, input: $input) {
          document { ${DOCUMENT_FIELDS} } configurationVersion
        }
      }`,
      { variables: { envelopeId, input: { name } }, operationName: "UpdateDocument" },
    );
    return result.updateDocument;
  },

  async replace(
    envelopeId: string,
    assetId: string,
    expectedConfigurationVersion: number,
    clearExistingFields: boolean,
  ) {
    const result = await graphqlRequest<{
      replaceDocument: { document: EnvelopeDocument | null; configurationVersion: number };
    }>(
      `mutation ReplaceDocument($envelopeId: ID!, $input: ReplaceDocumentInput!) {
        replaceDocument(envelopeId: $envelopeId, input: $input) {
          document { ${DOCUMENT_FIELDS} } configurationVersion
        }
      }`,
      {
        variables: {
          envelopeId,
          input: { assetId, expectedConfigurationVersion, clearExistingFields },
        },
        operationName: "ReplaceDocument",
      },
    );
    return result.replaceDocument;
  },

  async remove(envelopeId: string, clearExistingFields: boolean) {
    const result = await graphqlRequest<{
      removeDocument: { document: EnvelopeDocument | null; configurationVersion: number };
    }>(
      `mutation RemoveDocument($envelopeId: ID!, $input: RemoveDocumentInput) {
        removeDocument(envelopeId: $envelopeId, input: $input) {
          document { ${DOCUMENT_FIELDS} } configurationVersion
        }
      }`,
      {
        variables: { envelopeId, input: { clearExistingFields } },
        operationName: "RemoveDocument",
      },
    );
    return result.removeDocument;
  },
};
