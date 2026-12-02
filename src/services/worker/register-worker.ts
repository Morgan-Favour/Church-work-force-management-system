
import { prisma } from "@/lib/prisma";
import { validateInvite } from "@/lib/invite";
import { logActivity } from "@/lib/activity-log";
import { ApprovalStatus, InviteType } from "@prisma/client";

type RegisterWorkerInput = {
  token: string;
  fullName: string;
  phone: string;
  gender?: string;
};

export async function registerWorkerService({
  token,
  fullName,
  phone,
  gender,
}: RegisterWorkerInput) {
  const result = await validateInvite(token);

  if (!result.valid || !result.invite) {
    throw new Error(result.message ?? "Invalid invite.");
  }

  const invite = result.invite;

  if (invite.type !== InviteType.WORKER) {
    throw new Error("Invalid invite.");
  }

  const normalizedName = fullName.trim();
  const normalizedPhone = phone.trim();
  const normalizedGender = gender?.trim() || null;

  if (!normalizedName || !normalizedPhone) {
    throw new Error("Please provide your full name and phone number.");
  }

  if (!/^\d{11,15}$/.test(normalizedPhone)) {
    throw new Error("Phone number must contain 11 to 15 digits.");
  }

  if (invite.departments.length === 0) {
    throw new Error("This invite has no departments assigned.");
  }

  const departmentIds = [
    ...new Set(invite.departments.map(({ departmentId }) => departmentId)),
  ];

  return prisma.$transaction(async (tx) => {
    const activeDepartments = await tx.department.findMany({
      where: {
        id: { in: departmentIds },
        isActive: true,
      },
      select: { id: true },
    });

    if (activeDepartments.length !== departmentIds.length) {
      throw new Error(
        "One or more departments on this invitation are no longer active."
      );
    }

    // Reuse an existing pending registration for this phone number.
    const existingPending = await tx.pendingWorker.findFirst({
      where: {
        phone: normalizedPhone,
        status: ApprovalStatus.PENDING,
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    if (existingPending) {
      await tx.pendingWorkerDepartment.createMany({
        data: departmentIds.map((departmentId) => ({
          pendingWorkerId: existingPending.id,
          departmentId,
        })),
        skipDuplicates: true,
      });

      await logActivity(tx, {
        action: "WORKER_REGISTRATION_UPDATED",
        description: `${existingPending.fullName}'s pending registration was updated with additional department requests.`,
      });

      return tx.pendingWorker.findUniqueOrThrow({
        where: { id: existingPending.id },
        include: { departments: true },
      });
    }

    const pendingWorker = await tx.pendingWorker.create({
      data: {
        inviteId: invite.id,
        fullName: normalizedName,
        phone: normalizedPhone,
        gender: normalizedGender,
        departments: {
          create: departmentIds.map((departmentId) => ({
            departmentId,
          })),
        },
      },
      include: {
        departments: true,
      },
    });

    await logActivity(tx, {
      action: "WORKER_REGISTRATION",
      description: `${pendingWorker.fullName} submitted a worker registration.`,
    });

    return pendingWorker;
  });
}
