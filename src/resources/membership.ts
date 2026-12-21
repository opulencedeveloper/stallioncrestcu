import { Citizenship, Eligibility, EmploymentStatus } from "@/utils/enum";

// The answers of the membership application, in the words the applicant
// chose them in, for the review, the member's details and staff alike.

export const citizenshipNames: Record<Citizenship, string> = {
  [Citizenship.UsCitizen]: "US citizen",
  [Citizenship.PermanentResident]: "Permanent resident",
  [Citizenship.Neither]: "Neither",
};

export const employmentNames: Record<EmploymentStatus, string> = {
  [EmploymentStatus.Employed]: "Employed",
  [EmploymentStatus.SelfEmployed]: "Self-employed",
  [EmploymentStatus.Retired]: "Retired",
  [EmploymentStatus.Student]: "Student",
  [EmploymentStatus.NotWorking]: "Not working",
};

export const eligibilityNames: Record<Eligibility, string> = {
  [Eligibility.Community]: "I live, work or study in the community",
  [Eligibility.Family]: "A family member belongs",
  [Eligibility.Association]: "I'm joining through the community association",
};

export const identityContent = {
  ssn: "Social Security number",
  ssnHelp: "9 digits",
  showSsn: "Show Social Security number",
  hideSsn: "Hide Social Security number",
  ssnEnding: (last4: string) => `Ending in ${last4}`,
  citizenship: "Citizenship",
  employmentStatus: "Employment status",
  occupation: "Occupation",
  eligibility: "How you're eligible to join",
  acceptTerms: "I confirm the details I've entered are correct.",
  acceptElectronicDocuments: "I agree to receive documents electronically.",
  consentToggle: "Read what this means",
  consent: [
    "Your statements, your account terms and the notices about your membership come to you in online banking or by email. Nothing is sent on paper.",
    "To read them you need an email address that you check and an up-to-date web browser. You can print a statement from its page.",
  ],
  // Word for word the API's (src/lib/server/member/identity-fields.ts).
  errors: {
    ssnIncomplete: "Enter all 9 digits",
    ssnRefused: "We can't accept this number. Try 123-45-6789, or a number that starts with 912-24.",
    citizenship: "Choose your citizenship",
    // Only on the form, before anything is sent.
    citizenshipNeither: "Online opening is for US citizens and permanent residents.",
    employmentStatus: "Choose your employment status",
    occupation: "Occupation is required",
    occupationLength: (max: number) => `Occupation must be at most ${max} characters`,
    occupationCharacters: "Occupation can use letters, spaces and simple punctuation",
    eligibility: "Choose how you're eligible to join",
    acceptTerms: "Confirm that your details are correct",
    acceptElectronicDocuments: "Agree to receive documents electronically",
  },
};

// The member's own details (D99), and the rest of them for a member from
// before Phase 7B (D98).
export const memberDetailsContent = {
  title: "Your details",
  intro: "What we have on file for your membership.",
  back: "Security",
  loading: "Loading your details",
  contactTitle: "Contact",
  identityTitle: "Identity and membership",
  name: "Name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  finishTitle: "Finish your details",
  finishIntro: "We need a few more details for your membership. Your accounts work as before in the meantime.",
  save: "Save my details",
  saving: "Saving…",
  saved: "Your details are saved.",
  // On Home and on the Security page.
  finishCard: "Your membership is missing a few details. It takes a minute.",
  finishButton: "Finish your details",
  securityIntro: "Your contact details, identity and employment.",
  view: "View your details",
};
