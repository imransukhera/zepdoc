import { publicClient, storageClient } from "@/core/graphql-client";
import { clientEnv } from "@/core/config";
import { GraphQLRequestError, graphqlRequest } from "@/core/graphql-client";
import { assertMutationAllowed } from "@/core/connectivity";

import type { DocumentFieldType, DocumentFieldValueSource, RecipientRole } from "@/types/api";

export interface SigningContext {
  revisionId: string;
  revisionNumber: number;
  title: string;
  senderName?: string | null;
  recipient: { name: string; email: string; role: RecipientRole; status: string };
  document: { name: string; pageCount: number };
  consentRequired: boolean;
  consentAccepted: boolean;
  consentPolicyVersion: string;
  consentText?: string;
  permissions: {
    canView: boolean;
    canEditDraftFields: boolean;
    canSubmit: boolean;
    canDecline: boolean;
    canApprove: boolean;
  };
  progress: { requiredFields: number; completedRequiredFields: number };
}

export interface SigningField {
  fieldId: string;
  recipientId: string;
  assignedToViewer?: boolean;
  type: DocumentFieldType;
  label: string | null;
  placeholder: string | null;
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: boolean;
  readOnly: boolean;
  valueSource: DocumentFieldValueSource;
  configuration: Record<string, unknown> | null;
  radioGroupId: string | null;
  value: unknown | null;
  status: "DRAFT" | "SUBMITTED";
  signatureArtifactId: string | null;
  signatureMethod: "TYPED" | "DRAWN" | "UPLOADED" | null;
  signatureText: string | null;
  signatureStyleId: string | null;
  signaturePreviewUrl: string | null;
}

export interface SigningDocumentDownload {
  downloadUrl: string;
  expiresAt: string;
}

export type SignatureMethod = "TYPED" | "DRAWN" | "UPLOADED";

interface SigningValidation {
  valid: boolean;
  requiredFieldCount: number;
  completedRequiredFieldCount: number;
  errors: Array<{ code: string; fieldId: string | null; pageNumber: number | null; message: string }>;
}

export interface SigningCompletion {
  envelopeId: string;
  revisionId: string;
  status: string | null;
  completedAt: string;
  completionAccessToken: string | null;
}

export function createSigningService() {
  let credential: string | undefined;
  let revision: string | undefined;
  const clear = () => { credential = undefined; revision = undefined; };
  return {
  clear,
  async exchange(invitationToken: string) {
    const result = await graphqlRequest<{
      exchangeSigningInvitation: {
        signingCredential: string;
        credentialExpiresAt: string | null;
        revisionId: string;
        revisionRecipientId: string;
      };
    }>(
      `mutation ExchangeSigningInvitation($input: ExchangeSigningInvitationInput!) {
        exchangeSigningInvitation(input: $input) {
          signingCredential credentialExpiresAt revisionId revisionRecipientId
        }
      }`,
      {
        variables: { input: { invitationToken } },
        accessToken: null,
        retryAuthentication: false,
        operationName: "ExchangeSigningInvitation",
      },
    );
    credential = result.exchangeSigningInvitation.signingCredential;
    revision = result.exchangeSigningInvitation.revisionId;
    return result.exchangeSigningInvitation;
  },

  async context(): Promise<SigningContext> {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{ signingContext: SigningContext }>(
      `query SigningContext($signingCredential: String!) {
        signingContext(signingCredential: $signingCredential) {
          revisionId revisionNumber title senderName consentRequired consentAccepted consentPolicyVersion consentText
          recipient { name email role status }
          document { name pageCount }
          permissions { canView canEditDraftFields canSubmit canDecline canApprove }
          progress { requiredFields completedRequiredFields }
        }
      }`,
      {
        variables: { signingCredential },
        accessToken: null,
        retryAuthentication: false,
        operationName: "SigningContext",
      },
    );
    return result.signingContext;
  },

  async consent() {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{ acceptElectronicConsent: unknown }>(
      `mutation AcceptConsent($input: AcceptElectronicConsentInput!) {
        acceptElectronicConsent(input: $input) {
          accepted policyVersion acceptedAt idempotentReplay
        }
      }`,
      {
        variables: {
          input: {
            signingCredential,
            confirmElectronicConsent: true,
          },
        },
        accessToken: null,
        retryAuthentication: false,
        operationName: "AcceptConsent",
      },
    );
    return result.acceptElectronicConsent;
  },

  async fields(): Promise<SigningField[]> {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{ signingFields: SigningField[] }>(
      `query SigningFields($signingCredential: String!) {
        signingFields(signingCredential: $signingCredential) {
          fieldId recipientId assignedToViewer type label placeholder pageNumber x y width height
          required readOnly valueSource configuration radioGroupId value status signatureArtifactId
          signatureMethod signatureText signatureStyleId signaturePreviewUrl
        }
      }`,
      {
        variables: { signingCredential },
        accessToken: null,
        retryAuthentication: false,
        operationName: "SigningFields",
      },
    );
    return result.signingFields;
  },

  async documentDownloadUrl(): Promise<SigningDocumentDownload> {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{ signingDocumentDownloadUrl: SigningDocumentDownload }>(
      `query SigningDocumentDownloadUrl($signingCredential: String!) {
        signingDocumentDownloadUrl(signingCredential: $signingCredential) {
          downloadUrl expiresAt
        }
      }`,
      {
        variables: { signingCredential },
        accessToken: null,
        retryAuthentication: false,
        operationName: "SigningDocumentDownloadUrl",
      },
    );
    return result.signingDocumentDownloadUrl;
  },

  async uploadSignatureAsset(fieldId: string, image: Blob): Promise<string> {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    if (image.type !== "image/png" || image.size < 1 || image.size > 5 * 1024 * 1024) {
      throw new Error("Signature images must be PNG files no larger than 5 MiB.");
    }

    const requested = await graphqlRequest<{
      requestSigningAssetUpload: {
        assetId: string;
        uploadUrl: string;
        method: string;
        requiredHeaders: Array<{ name: string; value: string }>;
      };
    }>(
      `mutation RequestSigningAssetUpload($input: RequestSigningAssetUploadInput!) {
        requestSigningAssetUpload(input: $input) {
          assetId uploadUrl method requiredHeaders { name value }
        }
      }`,
      {
        variables: { input: { signingCredential, fieldId, sizeBytes: image.size } },
        accessToken: null,
        retryAuthentication: false,
        operationName: "RequestSigningAssetUpload",
      },
    );
    const request = requested.requestSigningAssetUpload;
    assertMutationAllowed();
    await storageClient.request({ url: request.uploadUrl, method: request.method,
      headers: Object.fromEntries(request.requiredHeaders.map(({ name, value }) => [name, value])),
      data: image });

    const confirmed = await graphqlRequest<{
      confirmSigningAssetUpload: { assetId: string; checksum: string; mimeType: string };
    }>(
      `mutation ConfirmSigningAssetUpload($input: ConfirmSigningAssetUploadInput!) {
        confirmSigningAssetUpload(input: $input) { assetId checksum mimeType }
      }`,
      {
        variables: { input: { signingCredential, fieldId, assetId: request.assetId } },
        accessToken: null,
        retryAuthentication: false,
        operationName: "ConfirmSigningAssetUpload",
      },
    );
    if (confirmed.confirmSigningAssetUpload.mimeType !== "image/png") {
      throw new Error("The server did not verify the signature image.");
    }
    return confirmed.confirmSigningAssetUpload.assetId;
  },

  async createSignature(
    input: {
      fieldId: string;
      method: SignatureMethod;
      adoptedText?: string;
      styleId?: string;
      assetId?: string;
    },
    idempotencyKey: string,
  ) {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{
      createSignature: { artifactId: string; checksum: string; method: string };
    }>(
      `mutation CreateSignature($input: CreateSignatureArtifactInput!, $idempotencyKey: String!) {
        createSignature(input: $input, idempotencyKey: $idempotencyKey) {
          artifactId checksum method
        }
      }`,
      {
        variables: { input: { signingCredential, ...input }, idempotencyKey },
        idempotencyKey,
        accessToken: null,
        retryAuthentication: false,
        operationName: "CreateSignature",
      },
    );
    return result.createSignature;
  },

  async saveFields(
    updates: Array<{ fieldId: string; value?: unknown; signatureArtifactId?: string }>,
    idempotencyKey: string,
  ) {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{ saveSigningFields: Array<{ fieldId: string; value: unknown; status: string }> }>(
      `mutation SaveSigningFields($input: SaveSigningFieldsInput!, $idempotencyKey: String!) {
        saveSigningFields(input: $input, idempotencyKey: $idempotencyKey) {
          fieldId value status
        }
      }`,
      {
        variables: { input: { signingCredential, updates }, idempotencyKey },
        idempotencyKey,
        accessToken: null,
        retryAuthentication: false,
        operationName: "SaveSigningFields",
      },
    );
    return result.saveSigningFields;
  },

  async validate() {
    const signingCredential = credential;
    if (!signingCredential) throw new Error("No restricted signing session.");
    try {
      const result = await graphqlRequest<{ validateSigningSubmission: SigningValidation }>(
        `query ValidateSigningSubmission($signingCredential: String!) {
          validateSigningSubmission(signingCredential: $signingCredential) {
            valid requiredFieldCount completedRequiredFieldCount
            errors { code fieldId pageNumber message }
          }
        }`,
        {
          variables: { signingCredential },
          accessToken: null,
          retryAuthentication: false,
          operationName: "ValidateSigningSubmission",
        },
      );
      return result.validateSigningSubmission;
    } catch (error) {
      if (!(error instanceof GraphQLRequestError) ||
          !error.message.includes('Cannot query field "validateSigningSubmission"')) throw error;

      const endpoint = new URL("/api/v1/signing/validate", clientEnv.apiUrl);
      // Keep invitation credentials on the same origin used for the exchange.
      if (endpoint.origin !== new URL(clientEnv.graphqlUrl).origin) throw error;
      const response = await publicClient.post<{ data: SigningValidation }>(
        endpoint.href, { signingCredential }, { withCredentials: false, timeout: 15_000 },
      );
      return response.data.data;
    }
  },

  async submit(idempotencyKey: string): Promise<SigningCompletion> {
    const signingCredential = credential;
    const revisionId = revision;
    if (!signingCredential || !revisionId) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{
      submitSignature: SigningCompletion;
    }>(
      `mutation SubmitSignature($input: SubmitSignatureInput!, $idempotencyKey: String!) {
        submitSignature(input: $input, idempotencyKey: $idempotencyKey) {
          envelopeId revisionId status completedAt completionAccessToken
        }
      }`,
      {
        variables: { input: { signingCredential, revisionId, confirmSigningIntent: true }, idempotencyKey },
        idempotencyKey,
        accessToken: null,
        retryAuthentication: false,
        operationName: "SubmitSignature",
      },
    );
    if (credential === signingCredential) clear();
    return result.submitSignature;
  },

  async approve(idempotencyKey: string): Promise<SigningCompletion> {
    const signingCredential = credential;
    const revisionId = revision;
    if (!signingCredential || !revisionId) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{
      approveEnvelope: Omit<SigningCompletion, "completedAt"> & { approvedAt: string };
    }>(
      `mutation ApproveEnvelope($input: ApproveEnvelopeInput!, $idempotencyKey: String!) {
        approveEnvelope(input: $input, idempotencyKey: $idempotencyKey) {
          envelopeId revisionId approvedAt status completionAccessToken
        }
      }`,
      {
        variables: {
          input: { signingCredential, revisionId, confirmApproval: true },
          idempotencyKey,
        },
        idempotencyKey,
        accessToken: null,
        retryAuthentication: false,
        operationName: "ApproveEnvelope",
      },
    );
    if (credential === signingCredential) clear();
    return { ...result.approveEnvelope, completedAt: result.approveEnvelope.approvedAt };
  },

  async decline(reason: string, idempotencyKey: string) {
    const signingCredential = credential;
    const revisionId = revision;
    if (!signingCredential || !revisionId) throw new Error("No restricted signing session.");
    const result = await graphqlRequest<{ declineEnvelope: unknown }>(
      `mutation DeclineEnvelope($input: DeclineEnvelopeInput!, $idempotencyKey: String!) {
        declineEnvelope(input: $input, idempotencyKey: $idempotencyKey)
      }`,
      {
        variables: {
          input: {
            signingCredential,
            revisionId,
            confirmDecline: true,
            ...(reason.trim() && { reason: reason.trim() }),
          },
          idempotencyKey,
        },
        idempotencyKey,
        accessToken: null,
        retryAuthentication: false,
        operationName: "DeclineEnvelope",
      },
    );
    if (credential === signingCredential) clear();
    return result.declineEnvelope;
  },

  async endSession() {
    const signingCredential = credential;
    if (!signingCredential) return;
    await graphqlRequest<{ endSigningSession: unknown }>(
      `mutation EndSigningSession($signingCredential: String!) {
        endSigningSession(signingCredential: $signingCredential)
      }`,
      {
        variables: { signingCredential },
        accessToken: null,
        retryAuthentication: false,
        operationName: "EndSigningSession",
      },
    );
    clear();
  },
};
}
