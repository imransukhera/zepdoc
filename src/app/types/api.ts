export type UserRole = "USER" | "ADMIN" | "SUPER_ADMIN";
export type UserStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
export type EmailDeliveryStatus = "ACCEPTED" | "FAILED" | "NOT_SENT" | "QUEUED";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
}

export interface UserProfile extends AuthUser {
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthPayload {
  accessToken: string;
  user: AuthUser;
  emailDeliveryStatus: EmailDeliveryStatus;
}

export interface AuthChallengePayload {
  challengeId: string;
  emailDeliveryStatus: EmailDeliveryStatus;
}

export interface AuthRegistrationResult {
  challengeId: string | null;
  emailDeliveryStatus: EmailDeliveryStatus;
  emailVerified: boolean;
  session: AuthPayload | null;
}

export interface AuthSession {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface AuthIdentity {
  id: string;
  provider: string;
  createdAt: string;
}

export interface GraphQLErrorItem {
  message: string;
  path?: Array<string | number>;
  extensions?: {
    code?: string;
    statusCode?: number;
    details?: unknown;
  };
}

export interface GraphQLResponse<TData> {
  data?: TData | null;
  errors?: GraphQLErrorItem[];
}

export type EnvelopeStatus =
  | "DRAFT"
  | "SENT"
  | "IN_PROGRESS"
  | "FINALIZING"
  | "COMPLETED"
  | "DECLINED"
  | "VOIDED"
  | "EXPIRED";

export interface EnvelopeSummary {
  id: string;
  title: string;
  subject: string;
  message: string | null;
  status: EnvelopeStatus;
  signingMode: "SEQUENTIAL" | "PARALLEL";
  configurationVersion: number;
  structuralVersion: number;
  issuedConfigurationVersion: number | null;
  currentRevisionId: string | null;
  workingConfigurationDiffersFromIssuedRevision: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type RecipientRole = "SIGNER" | "APPROVER" | "CC";
export type RecipientStatus = "PENDING" | "SENT" | "VIEWED" | "SIGNED" | "APPROVED" | "DECLINED";

export interface EnvelopeRecipient {
  id: string;
  envelopeId: string;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  jobTitle: string | null;
  role: RecipientRole;
  signingOrder: number;
  colorIndex?: number | null;
  status: RecipientStatus;
  viewedAt: string | null;
  signedAt: string | null;
  declinedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DocumentFieldType =
  | "SIGNATURE"
  | "INITIALS"
  | "TEXT"
  | "FULL_NAME"
  | "EMAIL"
  | "DATE_SIGNED"
  | "TEXTAREA"
  | "NUMBER"
  | "DATE"
  | "CHECKBOX"
  | "RADIO"
  | "DROPDOWN"
  | "ATTACHMENT";

export type DocumentFieldValueSource = "MANUAL" | "PREFILLED" | "SYSTEM";

export interface DocumentField {
  id: string;
  envelopeId: string;
  documentId: string;
  recipientId: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface EnvelopeDocument {
  id: string;
  envelopeId: string;
  sourceAssetId: string;
  name: string;
  pageCount: number;
  sourceAsset: {
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: string;
    checksum: string;
    verifiedAt: string;
  };
  fields: DocumentField[];
  createdAt: string;
  updatedAt: string;
}

export interface EnvelopeDetail extends EnvelopeSummary {
  creatorId: string;
  sentAt: string | null;
  completedAt: string | null;
  voidedAt: string | null;
  document: EnvelopeDocument | null;
  recipients: EnvelopeRecipient[];
}

export interface EnvelopeValidation {
  valid: boolean;
  configurationVersion: number;
  structuralVersion: number;
  errors: Array<{ code: string; message: string; recipientId: string | null; fieldId: string | null }>;
  warnings: Array<{ code: string; message: string; recipientId: string | null; fieldId: string | null }>;
}

export interface TemplateSummary {
  recipientCount?: number | null;
  id: string;
  name: string;
  description: string | null;
  subject: string;
  message: string | null;
  signingMode: "SEQUENTIAL" | "PARALLEL";
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  configurationVersion: number;
  structuralVersion: number;
  createdAt: string;
  updatedAt: string;
}
