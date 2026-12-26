const admissionOperations = [
  "Admission.beforeAccount",
  "Admission.beforeUser",
  "Admission.check",
  "Admission.claim",
  "Admission.decode",
  "Admission.findInviteBySecret",
  "Admission.getOAuthState",
  "Admission.lookupInviteSecret",
  "Admission.requireInvite",
] as const;

const readerOperations = [
  "AdmissionReader.findInvite",
  "AdmissionReader.hasOwner",
  "AdmissionReader.lockRanks",
  "AdmissionReader.lookupOwner",
] as const;

const writerOperations = [
  "AdmissionWriter.claimOwnership",
  "AdmissionWriter.consumeInvite",
  "AdmissionWriter.createEveryone",
  "AdmissionWriter.deleteInvite",
  "AdmissionWriter.grantRoles",
  "AdmissionWriter.insertOwner",
] as const;

export const authOperations = [
  ...admissionOperations,
  ...readerOperations,
  ...writerOperations,
] as const;

export type AuthOperation = (typeof authOperations)[number];

export const authOperation = <Name extends AuthOperation>(name: Name): Name => name;
