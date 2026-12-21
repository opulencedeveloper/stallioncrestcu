import { IIdentityDetails, IMemberAddress } from "../member/interface";
import { IMfaCodeInput } from "../mfa/interface";

export interface ISignUpInput extends IIdentityDetails {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  dateOfBirth: string;
  address: IMemberAddress;
  phone: string;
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

export interface IMfaSignInInput extends IMfaCodeInput {
  redirectTo?: string;
}

export interface IForgotPasswordInput {
  email: string;
}

export interface IResetPasswordInput {
  email: string;
  code: string;
  // The new one.
  password: string;
}

// Sign-out and refresh take no fields.
export type IEmptyInput = Record<string, never>;
