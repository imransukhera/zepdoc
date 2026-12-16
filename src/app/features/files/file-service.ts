import axios from "axios";
import { graphqlRequest, storageClient } from "@/core/graphql-client";
import { assertMutationAllowed } from "@/core/connectivity";

export interface UploadedAsset {
  id: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: string;
  checksum: string | null;
  pageCount: number | null;
  purpose: "SOURCE_PDF";
  status: "PENDING" | "UPLOADED" | "READY" | "FAILED" | "DELETED";
  verifiedAt: string | null;
  uploadExpiresAt: string | null;
  createdAt: string;
}

interface UploadRequest {
  asset: UploadedAsset;
  uploadUrl: string;
  method: "PUT";
  requiredHeaders: Array<{ name: string; value: string }>;
  expiresAt: string;
}

const ASSET_FIELDS = `
  id originalFilename mimeType sizeBytes checksum pageCount purpose status
  verifiedAt uploadExpiresAt createdAt
`;

export const fileService = {
  async uploadSourcePdf(
    file: File,
    onProgress: (progress: number) => void,
    signal?: AbortSignal,
  ): Promise<UploadedAsset> {
    assertMutationAllowed();
    if (file.type !== "application/pdf" && !(file.type === "" && /\.pdf$/i.test(file.name))) {
      throw new Error("Choose a PDF file.");
    }
    if (file.size < 1 || file.size > 50 * 1024 * 1024) {
      throw new Error("PDF files must be smaller than 50 MB.");
    }

    const requested = await graphqlRequest<{ requestFileUpload: UploadRequest }>(
      `mutation RequestFileUpload($input: RequestFileUploadInput!) {
        requestFileUpload(input: $input) {
          asset { ${ASSET_FIELDS} }
          uploadUrl method requiredHeaders { name value } expiresAt
        }
      }`,
      {
        variables: {
          input: {
            filename: file.name,
            mimeType: "application/pdf",
            sizeBytes: file.size,
            purpose: "SOURCE_PDF",
          },
        },
        operationName: "RequestFileUpload",
      },
    );
    const request = requested.requestFileUpload;

    try {
      assertMutationAllowed();
      const useXhr = new URL(request.uploadUrl).origin !== location.origin;
      await storageClient.put(request.uploadUrl, file, {
        ...(useXhr && { adapter: "xhr" }),
        headers: Object.fromEntries(
          request.requiredHeaders.map(({ name, value }) => [name, value]),
        ),
        withCredentials: false,
        timeout: 120_000,
        signal,
        onUploadProgress: (event) => {
          if (event.total) onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        },
      });
      if (signal?.aborted) throw new Error("Upload canceled.");
    } catch (error) {
      if (signal?.aborted) {
        try {
          await this.cancelUpload(request.asset.id);
        } catch {
          throw new Error("Upload cancellation could not be confirmed. The pending upload may expire automatically.");
        }
        throw new Error("Upload canceled.");
      }
      if (!axios.isAxiosError(error)) throw error;
      throw new Error("The PDF upload did not complete. Check your connection and retry.");
    }

    assertMutationAllowed();
    onProgress(100);
    const confirmed = await graphqlRequest<{ confirmFileUpload: UploadedAsset }>(
      `mutation ConfirmFileUpload($assetId: ID!) {
        confirmFileUpload(assetId: $assetId) { ${ASSET_FIELDS} }
      }`,
      { variables: { assetId: request.asset.id }, operationName: "ConfirmFileUpload" },
    );
    if (confirmed.confirmFileUpload.status !== "READY" || !confirmed.confirmFileUpload.checksum) {
      throw new Error("The server did not verify this PDF upload.");
    }
    return confirmed.confirmFileUpload;
  },

  async downloadUrl(assetId: string) {
    const result = await graphqlRequest<{
      requestFileDownload: { downloadUrl: string; expiresAt: string };
    }>(
      `mutation RequestFileDownload($assetId: ID!) {
        requestFileDownload(assetId: $assetId) { downloadUrl expiresAt }
      }`,
      { variables: { assetId }, operationName: "RequestFileDownload" },
    );
    return result.requestFileDownload;
  },

  async cancelUpload(assetId: string): Promise<boolean> {
    const result = await graphqlRequest<{ cancelFileUpload: boolean }>(
      "mutation CancelFileUpload($assetId: ID!) { cancelFileUpload(assetId: $assetId) }",
      { variables: { assetId }, operationName: "CancelFileUpload" },
    );
    return result.cancelFileUpload;
  },

  async fetchPdf(url: string): Promise<string> {
    return URL.createObjectURL(await this.fetchPdfBlob(url));
  },

  async fetchPdfBlob(url: string, signal?: AbortSignal): Promise<Blob> {
    const response = await storageClient.get<Blob>(url, { responseType: "blob", signal });
    
    const blob = response.data;
    if (blob.type !== "application/pdf") throw new Error("The authorized file is not a PDF.");
    return blob;
  },
};
