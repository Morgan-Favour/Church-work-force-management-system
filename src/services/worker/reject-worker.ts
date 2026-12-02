
import { prisma } from "@/lib/prisma";
import { ApprovalStatus } from "@prisma/client";
import { logActivity } from "@/lib/activity-log";

export async function rejectWorkerService(
  pendingWorkerId: string,
  actorId?: string,
  allowedDepartmentIds?: string[]
) {
  return prisma.$transaction(async (tx) => {
    const pending = await tx.pendingWorker.findUnique({
      where: {
        id: pendingWorkerId,
      },
      include: {
        departments: true,
      },
    });

    if (!pending) {
      throw new Error("Pending worker not found.");
    }

    if (pending.status !== ApprovalStatus.PENDING) {
      throw new Error("Worker has already been processed.");
    }

    const departmentIds = [
      ...new Set(
        pending.departments.map(
          (department) => department.departmentId
        )
      ),
    ];

    if (departmentIds.length === 0) {
      throw new Error("This registration has no departments assigned.");
    }

    // A leader must have authority over every requested department.
    if (
      allowedDepartmentIds &&
      departmentIds.some(
        (id) => !allowedDepartmentIds.includes(id)
      )
    ) {
      throw new Error(
        "You can only reject registrations for departments you lead. Please ask an administrator to review this registration."
      );
    }

    await tx.pendingWorker.update({
      where: {
        id: pendingWorkerId,
      },
      data: {
        status: ApprovalStatus.REJECTED,
      },
    });

    await tx.invite.update({
      where: {
        id: pending.inviteId,
      },
      data: {
        used: true,
      },
    });

    await logActivity(tx, {
      action: "REJECT_WORKER",
      description: `${pending.fullName}'s registration was rejected.`,
      actorId,
      departmentId: departmentIds[0],
    });
  });
}
