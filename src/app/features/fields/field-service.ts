import { graphqlRequest } from "@/core/graphql-client";
import type { DocumentField } from "@/types/api";

export type FieldInput = Omit<DocumentField, "id" | "envelopeId" | "documentId" | "createdAt" | "updatedAt">;

export type FieldOperation =
  | { operation: "CREATE"; clientId: string; field: FieldInput }
  | { operation: "UPDATE"; field: FieldInput & { id: string } }
  | { operation: "DELETE"; id: string };

export const fieldService = {
  async list(envelopeId: string): Promise<DocumentField[]> {
    const result = await graphqlRequest<{ fields: DocumentField[] }>(
      `query EnvelopeFields($envelopeId: ID!) {
        fields(envelopeId: $envelopeId) {
          id envelopeId documentId recipientId type label placeholder
          pageNumber x y width height required readOnly valueSource
          configuration radioGroupId createdAt updatedAt
        }
      }`,
      { variables: { envelopeId }, operationName: "EnvelopeFields" },
    );
    return result.fields;
  },

  async save(
    envelopeId: string,
    expectedStructuralVersion: number,
    operations: FieldOperation[],
    idempotencyKey: string,
  ) {
    if (operations.length === 0) throw new Error("There are no field changes to save.");
    const result = await graphqlRequest<{
      saveFields: { fields: DocumentField[]; structuralVersion: number };
    }>(
      `mutation SaveFields($envelopeId: ID!, $input: SaveDocumentFieldsInput!, $idempotencyKey: String!) {
        saveFields(envelopeId: $envelopeId, input: $input, idempotencyKey: $idempotencyKey) {
          structuralVersion
          fields {
            id envelopeId documentId recipientId type label placeholder
            pageNumber x y width height required readOnly valueSource
            configuration radioGroupId createdAt updatedAt
          }
        }
      }`,
      {
        variables: {
          envelopeId,
          input: { expectedStructuralVersion, operations },
          idempotencyKey,
        },
        idempotencyKey,
        operationName: "SaveFields",
      },
    );
    return result.saveFields;
  },
};
