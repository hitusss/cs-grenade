export const authOperations = [
  "Admission.beforeAccount",
  "Admission.beforeUser",
  "Admission.check",
  "Admission.claim",
  "Admission.decode",
  "Admission.getOAuthState",
  "Admission.requireInvite",
  "AdmissionReader.findInvite",
  "AdmissionReader.hasOwner",
  "AdmissionReader.lookupOwner",
  "AdmissionWriter.claimOwnership",
  "AdmissionWriter.consumeInvite",
  "AdmissionWriter.createEveryone",
  "AdmissionWriter.deleteInvite",
  "AdmissionWriter.grantRoles",
  "AdmissionWriter.insertOwner",
] as const;

export type AuthOperation = (typeof authOperations)[number];

export const authOperation = <Name extends AuthOperation>(name: Name): Name => name;
