
import { getServerSession } from "next-auth";
import { UserRole } from "@prisma/client";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/app-settings";

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export type LeaderSection =
  | "workers"
  | "attendance"
  | "approvals"
  | "departments";

const sectionSettings = {
  workers: "workersAccessEnabled",
  attendance: "attendanceAccessEnabled",
  approvals: "approvalsAccessEnabled",
  departments: "departmentsAccessEnabled",
} as const;

async function getCurrentUser() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    throw new AuthorizationError("Authentication required.");
  }

  const user = await prisma.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      role: true,
      isActive: true,
      leaderDepartments: {
        select: {
          departmentId: true,
          department: {
            select: {
              isActive: true,
            },
          },
        },
      },
    },
  });

  if (!user || !user.isActive) {
    throw new AuthorizationError("Your account is inactive.");
  }

  return {
    id: user.id,
    role: user.role,
    departmentIds: user.leaderDepartments.map(
      (item) => item.departmentId
    ),
    hasInactiveDepartment: user.leaderDepartments.some(
      (item) => !item.department.isActive
    ),
  };
}

export async function requireAdmin() {
  const user = await getCurrentUser();

  if (user.role !== UserRole.ADMIN) {
    throw new AuthorizationError("Administrator access required.");
  }

  return user;
}

export async function requireLeaderAccess() {
  const user = await getCurrentUser();

  // Admins always bypass leader restrictions.
  if (user.role === UserRole.ADMIN) {
    return user;
  }

  const settings = await getAppSettings();

  if (!settings.leadersAccessEnabled) {
    throw new AuthorizationError(
      "Leader application access is temporarily disabled."
    );
  }

  if (user.hasInactiveDepartment) {
    throw new AuthorizationError(
      "Access is disabled because one or more assigned departments are inactive."
    );
  }

  return user;
}

export async function requireSectionAccess(
  section: LeaderSection
) {
  const user = await requireLeaderAccess();

  // Admins always have full access.
  if (user.role === UserRole.ADMIN) {
    return user;
  }

  const settings = await getAppSettings();
  const settingKey = sectionSettings[section];

  if (!settings[settingKey]) {
    throw new AuthorizationError(
      `Access to ${section} is currently disabled.`
    );
  }

  return user;
}

export async function requireDepartmentAccess(
  departmentId: string,
  section?: LeaderSection
) {
  const user = section
    ? await requireSectionAccess(section)
    : await requireLeaderAccess();

  // Admins bypass department ownership restrictions.
  if (user.role === UserRole.ADMIN) {
    return user;
  }

  if (!user.departmentIds.includes(departmentId)) {
    throw new AuthorizationError(
      "You do not have access to this department."
    );
  }

  return user;
}
