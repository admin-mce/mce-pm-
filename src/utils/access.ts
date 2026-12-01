import { Machine, PMLog, TechUser, UserAccessContext } from '../types/pm';

export function isAdminRole(role: string | undefined | null): boolean {
  if (!role) return false;
  const r = role.trim().toLowerCase();
  return (
    r === 'admin' ||
    r.includes('admin') ||
    r.includes('manager') ||
    r.includes('supervisor') ||
    r.includes('ผู้ดูแล') ||
    r.includes('หัวหน้า')
  );
}

export function resolveUserAccess(
  loginEmail: string | null | undefined,
  users: TechUser[],
  fallbackDisplayName?: string | null
): UserAccessContext {
  const cleanEmail = (loginEmail ?? '').trim().toLowerCase();
  const hasEmailMapping = users.some((u) => u.Email.trim().length > 0);

  const matchedUser =
    cleanEmail.length > 0
      ? users.find((u) => u.Email.trim().toLowerCase() === cleanEmail) ?? null
      : null;

  if (matchedUser) {
    const admin = isAdminRole(matchedUser.Role);
    return {
      loginEmail: loginEmail ?? '',
      matchedUser,
      isAdmin: admin,
      displayName: matchedUser.users,
      roleLabel: matchedUser.Role || (admin ? 'Admin' : 'Technician'),
      hasEmailMapping,
    };
  }

  // Legacy safety fallback: if no emails are configured in the Users tab yet,
  // allow current user as Admin so they can configure the Users tab without lockout.
  if (!hasEmailMapping) {
    return {
      loginEmail: loginEmail ?? '',
      matchedUser: null,
      isAdmin: true,
      displayName: fallbackDisplayName || loginEmail || 'Admin',
      roleLabel: 'Admin (ยังไม่ได้ผูกอีเมลในแท็บ Users)',
      hasEmailMapping: false,
    };
  }

  // Email mapping IS active, but this email isn't in Users tab -> restricted technician view
  return {
    loginEmail: loginEmail ?? '',
    matchedUser: null,
    isAdmin: false,
    displayName: fallbackDisplayName || loginEmail || 'ผู้ใช้งาน',
    roleLabel: 'Technician (ยังไม่ได้เพิ่มอีเมลในแท็บ Users)',
    hasEmailMapping: true,
  };
}

export function doesMachineBelongToUser(
  machine: Machine,
  access: UserAccessContext
): boolean {
  if (access.isAdmin) return true;
  const assigned = (machine.AssignedTech ?? '').trim().toLowerCase();
  if (!assigned) return false;

  const techName = access.matchedUser?.users.trim().toLowerCase();
  const email = access.loginEmail.trim().toLowerCase();

  return (
    (Boolean(techName) && assigned === techName) ||
    (Boolean(email) && assigned === email)
  );
}

export function doesLogBelongToUser(
  log: PMLog,
  access: UserAccessContext,
  assignedMachineIds: Set<string>
): boolean {
  if (access.isAdmin) return true;
  const techName = access.matchedUser?.users.trim().toLowerCase();
  const logTech = (log.Technician ?? '').trim().toLowerCase();

  if (techName && logTech === techName) return true;
  if (assignedMachineIds.has(log.MachineID)) return true;
  return false;
}
