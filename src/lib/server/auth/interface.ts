import { IMemberAddress } from "../member/interface";

export interface ISignUpInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  dateOfBirth: string;
  address: IMemberAddress;
  phone: string;
  acceptTerms: boolean;
}

export interface IVerifyEmailInput {
  email: string;
  code: string;
  redirectTo?: string;
}

export interface IResendCodeInput {
  email: string;
}

export interface ISignInInput {
  email: string;
  password: string;
  redirectTo?: string;
}

// Sign-out and refresh take no fields.
export type IEmptyInput = Record<string, never>;
