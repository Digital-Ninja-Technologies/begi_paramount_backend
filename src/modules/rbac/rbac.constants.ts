export const PERMISSION_DOMAINS = [
  "User", "Role", "Permission", "Session", "Agent", "Dashboard",
  "AuditLog", "Contact", "File", "Notification", "Referral", "Commission", "Earning", "Withdrawal",
] as const;

export const PERMISSION_ACTIONS = [
  "CREATE", "READ", "UPDATE", "DELETE", "ADD", "MODIFY", "GET", "REMOVE",
  "REGISTER", "APPROVE", "REJECT", "ASSIGN", "EXPORT", "MANAGE", "SUSPEND", "MARK_PAID", "REVIEW", "RELEASE", "REVERSE", "CONFIRM_PAYMENT",
] as const;

export type PermissionDomain = typeof PERMISSION_DOMAINS[number];
export type PermissionAction = typeof PERMISSION_ACTIONS[number];
export const permissionKey = (domain: string, action: string) => `${domain}:${action}`;
export function generatePermissionDefinitions(domains: readonly string[] = PERMISSION_DOMAINS, actions: readonly string[] = PERMISSION_ACTIONS) {
  return domains.flatMap(domain => actions.map(action => ({ domain, action, name: permissionKey(domain, action), description: `${action.replaceAll("_", " ").toLowerCase()} ${domain}` })));
}
