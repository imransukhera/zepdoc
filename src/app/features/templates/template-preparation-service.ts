import { graphqlRequest } from "@/core/graphql-client";
import type { FieldOperation } from "@/features/fields/field-service";
import type { DocumentField, RecipientRole, TemplateSummary } from "@/types/api";

export interface TemplateRecipient {
  id: string;
  roleName: string;
  role: RecipientRole;
  signingOrder: number;
  colorIndex: number | null;
  defaultName: string | null;
  defaultEmail: string | null;
}

type TemplateField = Omit<DocumentField, "envelopeId" | "documentId"> & {
  templateId: string;
  templateDocumentId: string;
};

export interface TemplatePreparation {
  template: TemplateSummary;
  document: { id: string; sourceAssetId: string; name: string; pageCount: number } | null;
  recipients: TemplateRecipient[];
  fields: TemplateField[];
}

const recipientFields = "id roleName role signingOrder colorIndex defaultName defaultEmail";
const documentFields = "id sourceAssetId name pageCount";
const fieldFields = `
  id templateId templateDocumentId recipientId type label placeholder pageNumber
  x y width height required readOnly valueSource configuration radioGroupId createdAt updatedAt
`;

export const templatePreparationKey = (id: string) => ["templates", "preparation", id] as const;

export const templatePreparationService = {
  async get(id: string, signal?: AbortSignal) {
    const result = await graphqlRequest<{ templatePreparation: TemplatePreparation }>(
      `query TemplatePreparation($id: ID!) {
        templatePreparation(id: $id) {
          template { id name description subject message signingMode status configurationVersion structuralVersion createdAt updatedAt }
          document { ${documentFields} }
          recipients { ${recipientFields} }
          fields { ${fieldFields} }
        }
      }`, { variables: { id }, signal, operationName: "TemplatePreparation" },
    );
    return result.templatePreparation;
  },

  attach(id: string, sourceAssetId: string) {
    return graphqlRequest<{ attachTemplateDocument: NonNullable<TemplatePreparation['document']> }>(`mutation AttachTemplateDocument($id: ID!, $sourceAssetId: ID!) {
      attachTemplateDocument(id: $id, sourceAssetId: $sourceAssetId) { ${documentFields} }
    }`, { variables: { id, sourceAssetId }, operationName: "AttachTemplateDocument" });
  },

  addRecipient(id: string, input: Pick<TemplateRecipient, "roleName" | "role"> & Partial<Pick<TemplateRecipient, "defaultName" | "defaultEmail">>) {
    return graphqlRequest(`mutation AddTemplateRecipient($id: ID!, $input: AddTemplateRecipientInput!) {
      addTemplateRecipient(id: $id, input: $input) { ${recipientFields} }
    }`, { variables: { id, input }, operationName: "AddTemplateRecipient" });
  },

  updateRecipient(id: string, recipientId: string, input: Partial<Pick<TemplateRecipient, "roleName" | "role" | "colorIndex" | "defaultName" | "defaultEmail">>) {
    return graphqlRequest<{ updateTemplateRecipient: TemplateRecipient }>(`mutation UpdateTemplateRecipient($id: ID!, $recipientId: ID!, $input: UpdateTemplateRecipientInput!) {
      updateTemplateRecipient(id: $id, recipientId: $recipientId, input: $input) { ${recipientFields} }
    }`, { variables: { id, recipientId, input }, operationName: "UpdateTemplateRecipient" });
  },

  removeRecipient(id: string, recipientId: string, input: { reassignTo?: string; clearAssignedFields?: boolean }) {
    return graphqlRequest(`mutation RemoveTemplateRecipient($id: ID!, $recipientId: ID!, $input: RemoveTemplateRecipientInput) {
      removeTemplateRecipient(id: $id, recipientId: $recipientId, input: $input)
    }`, { variables: { id, recipientId, input }, operationName: "RemoveTemplateRecipient" });
  },

  reorderRecipients(id: string, recipientIds: string[]) {
    return graphqlRequest(`mutation ReorderTemplateRecipients($id: ID!, $recipientIds: [ID!]!) {
      reorderTemplateRecipients(id: $id, recipientIds: $recipientIds) { ${recipientFields} }
    }`, { variables: { id, recipientIds }, operationName: "ReorderTemplateRecipients" });
  },

  async saveFields(id: string, expectedStructuralVersion: number, operations: FieldOperation[], idempotencyKey: string) {
    const result = await graphqlRequest<{ saveTemplateFields: { structuralVersion: number; configurationVersion: number; fields: TemplateField[] } }>(
      `mutation SaveTemplateFields($id: ID!, $input: SaveDocumentFieldsInput!, $idempotencyKey: String!) {
        saveTemplateFields(id: $id, input: $input, idempotencyKey: $idempotencyKey) {
          structuralVersion configurationVersion
          fields { ${fieldFields} }
        }
      }`, {
        variables: { id, input: { expectedStructuralVersion, operations }, idempotencyKey },
        idempotencyKey,
        operationName: "SaveTemplateFields",
      },
    );
    return result.saveTemplateFields;
  },
};
