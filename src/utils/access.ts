import { JobReport, Machine, PMLog, TechUser, UserAccessContext } from '../types/pm';

export const PM_FIELD_TEAMS = ['A', 'B', 'C', 'D', 'PC'] as const;
export type PMFieldTeamCode = (typeof PM_FIELD_TEAMS)[number];

export const PM_TEAMS = ['A', 'B', 'C', 'D', 'PC', 'MCE'] as const;
export type PMTeamCode = (typeof PM_TEAMS)[number];

const KNOWN_TEAM_SET = new Set<string>(PM_TEAMS);

export function normalizeTeamCode(raw?: string | null): string {
  if (!raw) return '';
  let cleaned = raw.trim();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/^(ทีม|team)\s*[:\-]?\s*/i, '').trim();
  return cleaned.toUpperCase();
}

export function extractAssignedTeamCode(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasExplicitPrefix = /^(ทีม|team)/i.test(trimmed);
  const code = normalizeTeamCode(trimmed);
  if (!code) return '';
  if (hasExplicitPrefix || KNOWN_TEAM_SET.has(code)) {
    return code;
  }
  return '';
}

export function formatTeamLabel(raw?: string | null): string {
  const code = normalizeTeamCode(raw);
  return code ? `ทีม ${code}` : '';
}

export function formatAssignedTargetLabel(
  assignedTech?: string | null,
  users: TechUser[] = []
): string {
  const raw = (assignedTech ?? '').trim();
  if (!raw) return 'ยังไม่ระบุ';

  const teamCode = extractAssignedTeamCode(raw);
  if (teamCode) return `ทีม ${teamCode}`;

  const matched = users.find(
    (u) =>
      u.users.trim().toLowerCase() === raw.toLowerCase() ||
      (u.Email && u.Email.trim().toLowerCase() === raw.toLowerCase())
  );
  if (matched) {
    const userTeam = normalizeTeamCode(matched.Team);
    return userTeam ? `${matched.users} (ทีม ${userTeam})` : matched.users;
  }

  return raw;
}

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
      team: normalizeTeamCode(matchedUser.Team),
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
      team: '',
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
    team: '',
    hasEmailMapping: true,
  };
}

export function getTeamMemberIdentifiers(teamCode: string, users: TechUser[]): Set<string> {
  const normalizedTarget = normalizeTeamCode(teamCode);
  const identifiers = new Set<string>();
  if (!normalizedTarget) return identifiers;

  users.forEach((u) => {
    if (normalizeTeamCode(u.Team) === normalizedTarget) {
      const name = u.users.trim().toLowerCase();
      const email = u.Email.trim().toLowerCase();
      if (name) identifiers.add(name);
      if (email) identifiers.add(email);
    }
  });
  return identifiers;
}

export function getUserAndTeamIdentifiers(
  access: UserAccessContext,
  users: TechUser[] = []
): Set<string> {
  const identifiers = new Set<string>();
  const selfName = access.matchedUser?.users.trim().toLowerCase();
  const selfEmail = access.loginEmail.trim().toLowerCase();
  if (selfName) identifiers.add(selfName);
  if (selfEmail) identifiers.add(selfEmail);

  if (access.team) {
    getTeamMemberIdentifiers(access.team, users).forEach((id) => identifiers.add(id));
  }
  return identifiers;
}

export function doesMachineBelongToUser(
  machine: Machine,
  access: UserAccessContext,
  users: TechUser[] = []
): boolean {
  if (access.isAdmin) return true;
  const assignedRaw = (machine.AssignedTech ?? '').trim();
  if (!assignedRaw) return false;

  const assignedLower = assignedRaw.toLowerCase();
  const teamIdentifiers = getUserAndTeamIdentifiers(access, users);
  if (teamIdentifiers.has(assignedLower)) return true;

  if (access.team) {
    const assignedTeam = extractAssignedTeamCode(assignedRaw);
    if (assignedTeam && assignedTeam === access.team) {
      return true;
    }
  }

  return false;
}

export function doesLogBelongToUser(
  log: PMLog,
  access: UserAccessContext,
  assignedMachineIds: Set<string>,
  users: TechUser[] = []
): boolean {
  if (access.isAdmin) return true;
  if (assignedMachineIds.has(log.MachineID)) return true;

  const logTechRaw = (log.Technician ?? '').trim();
  if (!logTechRaw) return false;

  const teamIdentifiers = getUserAndTeamIdentifiers(access, users);
  if (teamIdentifiers.has(logTechRaw.toLowerCase())) return true;

  if (access.team) {
    const logTeam = extractAssignedTeamCode(logTechRaw);
    if (logTeam && logTeam === access.team) {
      return true;
    }
  }

  return false;
}

export function doesJobReportBelongToUser(
  report: JobReport,
  access: UserAccessContext,
  assignedMachineIds: Set<string>,
  users: TechUser[] = []
): boolean {
  if (access.isAdmin) return true;
  if (report.MachineID && assignedMachineIds.has(report.MachineID)) return true;

  const teamIdentifiers = getUserAndTeamIdentifiers(access, users);
  const techRaw = (report.Technician ?? '').trim();
  const receiverRaw = (report.ReceiverName ?? '').trim();
  if (techRaw && teamIdentifiers.has(techRaw.toLowerCase())) return true;
  if (receiverRaw && teamIdentifiers.has(receiverRaw.toLowerCase())) return true;

  if (access.team && techRaw) {
    const techTeam = extractAssignedTeamCode(techRaw);
    if (techTeam && techTeam === access.team) {
      return true;
    }
  }

  return false;
}

export function doesMachineMatchAdminFilter(
  machine: Machine,
  filterValue: string,
  users: TechUser[]
): boolean {
  if (!filterValue) return true;
  const assignedRaw = (machine.AssignedTech ?? '').trim();

  if (filterValue === '__unassigned__') {
    return assignedRaw.length === 0;
  }

  if (filterValue.startsWith('__team__:')) {
    const targetTeam = normalizeTeamCode(filterValue.slice('__team__:'.length));
    if (!targetTeam || !assignedRaw) return false;
    if (extractAssignedTeamCode(assignedRaw) === targetTeam) return true;
    const members = getTeamMemberIdentifiers(targetTeam, users);
    return members.has(assignedRaw.toLowerCase());
  }

  if (!assignedRaw) return false;
  const filterLower = filterValue.trim().toLowerCase();
  if (assignedRaw.toLowerCase() === filterLower) return true;

  // If filtering by a specific user who belongs to a Team, include their Team's & teammates' queues
  const selectedUser = users.find(
    (u) =>
      u.users.trim().toLowerCase() === filterLower ||
      (u.Email && u.Email.trim().toLowerCase() === filterLower)
  );
  const userTeam = normalizeTeamCode(selectedUser?.Team);
  if (userTeam) {
    if (extractAssignedTeamCode(assignedRaw) === userTeam) return true;
    const members = getTeamMemberIdentifiers(userTeam, users);
    if (members.has(assignedRaw.toLowerCase())) return true;
  }

  return false;
}

export function doesLogMatchAdminFilter(
  log: PMLog,
  filterValue: string,
  filteredMachineIds: Set<string>,
  users: TechUser[]
): boolean {
  if (!filterValue) return true;
  if (filteredMachineIds.has(log.MachineID)) return true;
  if (filterValue === '__unassigned__') return false;

  const logTechRaw = (log.Technician ?? '').trim();
  if (!logTechRaw) return false;

  if (filterValue.startsWith('__team__:')) {
    const targetTeam = normalizeTeamCode(filterValue.slice('__team__:'.length));
    if (!targetTeam) return false;
    if (extractAssignedTeamCode(logTechRaw) === targetTeam) return true;
    const members = getTeamMemberIdentifiers(targetTeam, users);
    return members.has(logTechRaw.toLowerCase());
  }

  const filterLower = filterValue.trim().toLowerCase();
  if (logTechRaw.toLowerCase() === filterLower) return true;

  // If filtering by a specific user who belongs to a Team, include their Team's & teammates' logs
  const selectedUser = users.find(
    (u) =>
      u.users.trim().toLowerCase() === filterLower ||
      (u.Email && u.Email.trim().toLowerCase() === filterLower)
  );
  const userTeam = normalizeTeamCode(selectedUser?.Team);
  if (userTeam) {
    if (extractAssignedTeamCode(logTechRaw) === userTeam) return true;
    const members = getTeamMemberIdentifiers(userTeam, users);
    if (members.has(logTechRaw.toLowerCase())) return true;
  }

  return false;
}

export function doesJobReportMatchAdminFilter(
  report: JobReport,
  filterValue: string,
  filteredMachineIds: Set<string>,
  users: TechUser[]
): boolean {
  if (!filterValue) return true;
  if (report.MachineID && filteredMachineIds.has(report.MachineID)) return true;

  const techRaw = (report.Technician ?? '').trim();
  if (filterValue === '__unassigned__') {
    return techRaw.length === 0;
  }
  if (!techRaw) return false;

  if (filterValue.startsWith('__team__:')) {
    const targetTeam = normalizeTeamCode(filterValue.slice('__team__:'.length));
    if (!targetTeam) return false;
    if (extractAssignedTeamCode(techRaw) === targetTeam) return true;
    const members = getTeamMemberIdentifiers(targetTeam, users);
    return members.has(techRaw.toLowerCase());
  }

  const filterLower = filterValue.trim().toLowerCase();
  if (techRaw.toLowerCase() === filterLower) return true;

  const selectedUser = users.find(
    (u) =>
      u.users.trim().toLowerCase() === filterLower ||
      (u.Email && u.Email.trim().toLowerCase() === filterLower)
  );
  const userTeam = normalizeTeamCode(selectedUser?.Team);
  if (userTeam) {
    if (extractAssignedTeamCode(techRaw) === userTeam) return true;
    const members = getTeamMemberIdentifiers(userTeam, users);
    if (members.has(techRaw.toLowerCase())) return true;
  }

  return false;
}
