export interface ManualCertificateFields {
  holderName?: string;
  issuer?: string;
  credential?: string;
  country?: string;
  dateOnCertificate?: string;
  credentialIdOrLink?: string;
  additionalDetails?: string;
}

export interface VerifyRequestMeta {
  todayDate: string; // required: the model has no clock, caller must supply it
  jurisdiction?: string;
  consentConfirmed: boolean;
  wantJson: boolean;
}

export interface VerifyResponse {
  ok: boolean;
  report?: string; // markdown report text returned by the model
  error?: string;
}
