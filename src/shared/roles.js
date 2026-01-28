// src/shared/roles.js

export const ROLE_ORDER = [
  "viewer",
  "drafter",
  "reviewer",
  "approver",
];

export function hasRole(userRole, requiredRole) {
  if (!userRole) return false;
  return (
    ROLE_ORDER.indexOf(userRole) >=
    ROLE_ORDER.indexOf(requiredRole)
  );
}
