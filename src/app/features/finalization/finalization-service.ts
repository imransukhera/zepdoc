import { graphqlRequest } from "@/core/graphql-client";

export interface FinalizationStatus {
  revisionId: string;
  signingStatus: "COMPLETED" | "IN_PROGRESS";
  finalizationStatus: "NOT_REQUIRED" | "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  requiredRecipientCount: number;
  completedRecipientCount: number;
  signedDocumentAvailable: boolean;
  auditCertificateAvailable: boolean;
  progressPercent: number;
  processingStage: string;
  processingMessage: string;
  attemptCount: number;
  startedAt: string | null;
  updatedAt: string | null;
  canRetry: boolean;
  errorCode: string | null;
}

export interface CompletionLinkInfo {
  title: string;
  revisionNumber: number;
  canDownloadAuditCertificate: boolean;
  signedDocumentAvailable: boolean;
  auditCertificateAvailable: boolean;
  finalizationStatus: FinalizationStatus["finalizationStatus"];
  requiredRecipientCount: number;
  completedRecipientCount: number;
  progressPercent: number;
  processingStage: string;
  processingMessage: string;
  attemptCount: number;
  startedAt: string | null;
  updatedAt: string | null;
}

export const finalizationService = {
  async status(envelopeId: string, revisionId: string, signal?: AbortSignal): Promise<FinalizationStatus> {
    const result = await graphqlRequest<{ finalizationStatus: FinalizationStatus }>(
      `query FinalizationStatus($envelopeId: ID!, $revisionId: ID!) {
        finalizationStatus(envelopeId: $envelopeId, revisionId: $revisionId) {
          revisionId signingStatus finalizationStatus requiredRecipientCount completedRecipientCount
          signedDocumentAvailable auditCertificateAvailable progressPercent processingStage processingMessage
          attemptCount startedAt updatedAt canRetry errorCode
        }
      }`,
      {
        variables: { envelopeId, revisionId },
        operationName: "FinalizationStatus", signal,
      },
    );
    return result.finalizationStatus;
  },

  async signedDownload(envelopeId: string, revisionId: string, attachment = false) {
    const result = await graphqlRequest<{
      signedDocumentDownloadUrl: {
        url: string;
        filename: string;
        mimeType: string;
        expiresAt: string;
      };
    }>(
      `query SignedDocumentDownloadUrl($envelopeId: ID!, $revisionId: ID!, $attachment: Boolean = false) {
        signedDocumentDownloadUrl(envelopeId: $envelopeId, revisionId: $revisionId, attachment: $attachment) {
          url filename mimeType expiresAt
        }
      }`,
      { variables: { envelopeId, revisionId, attachment }, operationName: "SignedDocumentDownloadUrl" },
    );
    return result.signedDocumentDownloadUrl;
  },

  async certificateDownload(envelopeId: string, revisionId: string, attachment = false) {
    const result = await graphqlRequest<{
      auditCertificateDownloadUrl: {
        url: string;
        filename: string;
        mimeType: string;
        expiresAt: string;
      };
    }>(
      `query AuditCertificateDownloadUrl($envelopeId: ID!, $revisionId: ID!, $attachment: Boolean = false) {
        auditCertificateDownloadUrl(envelopeId: $envelopeId, revisionId: $revisionId, attachment: $attachment) {
          url filename mimeType expiresAt
        }
      }`,
      { variables: { envelopeId, revisionId, attachment }, operationName: "AuditCertificateDownloadUrl" },
    );
    return result.auditCertificateDownloadUrl;
  },

  async artifacts(envelopeId: string, revisionId: string) {
    const result = await graphqlRequest<{
      envelopeArtifacts: Array<{
        artifactType: "SIGNED_PDF" | "AUDIT_CERTIFICATE" | "COMBINED_PACKAGE";
        filename: string;
        mimeType: string;
        sizeBytes: string;
        pageCount: number | null;
        checksumSha256: string;
        renderingVersion: number;
        publishedAt: string;
      }>;
    }>(
      `query EnvelopeArtifacts($envelopeId: ID!, $revisionId: ID!) {
        envelopeArtifacts(envelopeId: $envelopeId, revisionId: $revisionId) {
          artifactType filename mimeType sizeBytes pageCount checksumSha256 renderingVersion publishedAt
        }
      }`,
      { variables: { envelopeId, revisionId }, operationName: "EnvelopeArtifacts" },
    );
    return result.envelopeArtifacts;
  },

  async completionLinkInfo(accessToken: string, signal?: AbortSignal): Promise<CompletionLinkInfo> {
    const result = await graphqlRequest<{ completionLinkInfo: CompletionLinkInfo }>(
      `query CompletionLinkInfo($accessToken: String!) {
        completionLinkInfo(accessToken: $accessToken) {
          title revisionNumber canDownloadAuditCertificate signedDocumentAvailable auditCertificateAvailable
          finalizationStatus requiredRecipientCount completedRecipientCount progressPercent processingStage
          processingMessage attemptCount startedAt updatedAt
        }
      }`,
      {
        variables: { accessToken },
        accessToken: null,
        retryAuthentication: false,
        operationName: "CompletionLinkInfo", signal,
      },
    );
    return result.completionLinkInfo;
  },

  async completionArtifactDownload(
    accessToken: string,
    artifactType: "SIGNED_PDF" | "AUDIT_CERTIFICATE",
    attachment = true,
  ) {
    const result = await graphqlRequest<{
      completionArtifactDownloadUrl: {
        url: string;
        filename: string;
        mimeType: string;
        expiresAt: string;
      };
    }>(
      `query CompletionArtifactDownload($accessToken: String!, $artifactType: FinalizationArtifactType!, $attachment: Boolean = true) {
        completionArtifactDownloadUrl(accessToken: $accessToken, artifactType: $artifactType, attachment: $attachment) {
          url filename mimeType expiresAt
        }
      }`,
      {
        variables: { accessToken, artifactType, attachment },
        accessToken: null,
        retryAuthentication: false,
        operationName: "CompletionArtifactDownload",
      },
    );
    return result.completionArtifactDownloadUrl;
  },

  async verify(envelopeId: string, revisionId: string, artifactType: string, sha256: string) {
    const result = await graphqlRequest<{
      verifyDocumentIntegrity: {
        matches: boolean;
        algorithm: string;
        artifactType: string;
        revisionNumber: number;
      };
    }>(
      `query VerifyDocumentIntegrity($envelopeId: ID!, $revisionId: ID!, $artifactType: FinalizationArtifactType!, $sha256: String!) {
        verifyDocumentIntegrity(envelopeId: $envelopeId, revisionId: $revisionId, artifactType: $artifactType, sha256: $sha256) {
          matches algorithm artifactType revisionNumber
        }
      }`,
      { variables: { envelopeId, revisionId, artifactType, sha256 }, operationName: "VerifyDocumentIntegrity" },
    );
    return result.verifyDocumentIntegrity;
  },

  async retry(envelopeId: string, revisionId: string, idempotencyKey: string) {
    const result = await graphqlRequest<{
      retryFinalization: { revisionId: string; status: string };
    }>(
      `mutation RetryFinalization($envelopeId: ID!, $revisionId: ID!, $idempotencyKey: String!) {
        retryFinalization(envelopeId: $envelopeId, revisionId: $revisionId, idempotencyKey: $idempotencyKey) {
          revisionId status
        }
      }`,
      {
        variables: { envelopeId, revisionId, idempotencyKey },
        idempotencyKey,
        operationName: "RetryFinalization",
      },
    );
    return result.retryFinalization;
  },
};
