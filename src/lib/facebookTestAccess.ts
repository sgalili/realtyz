export function canSeeFacebookTestCard(input: {
  authenticated: boolean;
  simulated: boolean;
  rolesResolved: boolean;
  isSuperAdmin: boolean;
}) {
  return input.authenticated && !input.simulated && input.rolesResolved && input.isSuperAdmin;
}
