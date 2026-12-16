import { graphqlRequest } from "@/core/graphql-client";
import type { TemplateSummary } from "@/types/api";

const TEMPLATE_FIELDS = `
  id name description subject message signingMode status
  configurationVersion structuralVersion createdAt updatedAt
`;

export interface TemplateListResult {
  items: TemplateSummary[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

export const templateService = {
  async list(input: {
    first?: number;
    after?: string;
    status?: "DRAFT" | "ACTIVE" | "ARCHIVED";
    search?: string;
    sort?: "NEWEST" | "OLDEST";
  } = {}, signal?: AbortSignal): Promise<TemplateListResult> {
    const result = await graphqlRequest<{ myTemplates: TemplateListResult }>(
      `query MyTemplates($first: Int, $after: String, $status: TemplateStatus, $search: String, $sort: TemplateSort) {
        myTemplates(first: $first, after: $after, status: $status, search: $search, sort: $sort) {
          items { ${TEMPLATE_FIELDS} recipientCount }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { variables: input, operationName: "MyTemplates", signal },
    );
    return result.myTemplates;
  },

  async create(input: {
    name: string;
    description?: string | null;
    subject: string;
    message?: string | null;
    signingMode?: "SEQUENTIAL" | "PARALLEL";
  }, idempotencyKey: string): Promise<TemplateSummary> {
    const result = await graphqlRequest<{ createTemplate: TemplateSummary }>(
      `mutation CreateTemplate($input: CreateTemplateInput!, $idempotencyKey: String!) {
        createTemplate(input: $input, idempotencyKey: $idempotencyKey) { ${TEMPLATE_FIELDS} }
      }`,
      {
        variables: { input, idempotencyKey },
        idempotencyKey,
        operationName: "CreateTemplate",
      },
    );
    return result.createTemplate;
  },

  async update(id: string, input: {
    name?: string;
    description?: string | null;
    subject?: string;
    message?: string | null;
    signingMode?: "SEQUENTIAL" | "PARALLEL";
    status?: "DRAFT" | "ACTIVE" | "ARCHIVED";
    expectedConfigurationVersion?: number;
  }): Promise<TemplateSummary> {
    const result = await graphqlRequest<{ updateTemplate: TemplateSummary }>(
      `mutation UpdateTemplate($id: ID!, $input: UpdateTemplateInput!) {
        updateTemplate(id: $id, input: $input) { ${TEMPLATE_FIELDS} }
      }`,
      { variables: { id, input }, operationName: "UpdateTemplate" },
    );
    return result.updateTemplate;
  },

  async remove(id: string): Promise<boolean> {
    const result = await graphqlRequest<{ deleteTemplate: boolean }>(
      "mutation DeleteTemplate($id: ID!) { deleteTemplate(id: $id) }",
      { variables: { id }, operationName: "DeleteTemplate" },
    );
    return result.deleteTemplate;
  },

  async duplicate(id: string, name: string | undefined, idempotencyKey: string) {
    const result = await graphqlRequest<{ duplicateTemplate: TemplateSummary }>(
      `mutation DuplicateTemplate($id: ID!, $input: DuplicateTemplateInput, $idempotencyKey: String!) {
        duplicateTemplate(id: $id, input: $input, idempotencyKey: $idempotencyKey) {
          ${TEMPLATE_FIELDS}
        }
      }`,
      {
        variables: { id, input: name ? { name } : null, idempotencyKey },
        idempotencyKey,
        operationName: "DuplicateTemplate",
      },
    );
    return result.duplicateTemplate;
  },

  async validate(id: string, signal?: AbortSignal) {
    const result = await graphqlRequest<{
      validateTemplate: {
        valid: boolean;
        configurationVersion: number;
        structuralVersion: number;
        errors: Array<{ code: string; message: string; recipientId: string | null; fieldId: string | null }>;
        warnings: Array<{ code: string; message: string; recipientId: string | null; fieldId: string | null }>;
      };
    }>(
      `mutation ValidateTemplate($id: ID!) {
        validateTemplate(id: $id) {
          valid configurationVersion structuralVersion
          errors { code message recipientId fieldId }
          warnings { code message recipientId fieldId }
        }
      }`,
      { variables: { id }, signal, operationName: "ValidateTemplate" },
    );
    return result.validateTemplate;
  },

  async createEnvelopeFromTemplate(
    templateId: string,
    input: {
      expectedConfigurationVersion: number;
      title: string;
      subject?: string;
      message?: string | null;
      recipientAssignments?: Array<{ templateRecipientId: string; name: string; email: string; contactId?: string }>;
    },
    idempotencyKey: string,
  ) {
    const result = await graphqlRequest<{
      createEnvelopeFromTemplate: { envelopeId: string; configurationVersion: number };
    }>(
      `mutation CreateEnvelopeFromTemplate($templateId: ID!, $input: CreateEnvelopeFromTemplateInput!, $idempotencyKey: String!) {
        createEnvelopeFromTemplate(templateId: $templateId, input: $input, idempotencyKey: $idempotencyKey) {
          envelopeId configurationVersion
        }
      }`,
      {
        variables: { templateId, input, idempotencyKey },
        idempotencyKey,
        operationName: "CreateEnvelopeFromTemplate",
      },
    );
    return result.createEnvelopeFromTemplate;
  },
};
