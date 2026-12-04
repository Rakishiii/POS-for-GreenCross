// Role hierarchy shared by the server checks and the client navigation.
export const ROLES = ['Cashier', 'Pharmacist', 'Manager', 'Admin'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_ORDER: Record<string, number> = {
  Cashier: 1,
  Pharmacist: 2,
  Manager: 3,
  Admin: 4,
}

export function roleAtLeast(role: string | null | undefined, minimumRole: string) {
  return (ROLE_ORDER[role || ''] || 0) >= (ROLE_ORDER[minimumRole] || 0)
}
