
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity-log";
import { ApprovalStatus } from "@prisma/client";

export async function approveWorkerService(
  pendingWorkerId: string,
  actorId?: string,
  allowedDepartmentIds?: string[]
) {
  return prisma.$transaction(async (tx) => {
    const pending = await tx.pendingWorker.findUnique({
      where: { id: pendingWorkerId },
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

    if (!pending.phone) {
      throw new Error("Worker has not completed registration.");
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
        "You can only approve registrations for departments you lead. Please ask an administrator to review this registration."
      );
    }

    const activeDepartments = await tx.department.findMany({
      where: {
        id: { in: departmentIds },
        isActive: true,
      },
      select: { id: true },
    });

    if (activeDepartments.length !== departmentIds.length) {
      throw new Error(
        "One or more requested departments are no longer active. Review the registration before approving it."
      );
    }

    let worker = await tx.worker.findUnique({
      where: { phone: pending.phone },
    });

    let profileReused = true;

    if (!worker) {
      worker = await tx.worker.create({
        data: {
          fullName: pending.fullName,
          phone: pending.phone,
          gender: pending.gender,
          isActive: true,
        },
      });

      profileReused = false;
    }

    await tx.workerDepartment.createMany({
      data: departmentIds.map((departmentId) => ({
        workerId: worker.id,
        departmentId,
      })),
      skipDuplicates: true,
    });

    await tx.pendingWorker.update({
      where: { id: pending.id },
      data: { status: ApprovalStatus.APPROVED },
    });

    await logActivity(tx, {
      action: "APPROVE_WORKER",
      description: profileReused
        ? `${worker.fullName}'s existing worker profile was approved for additional department membership(s).`
        : `${worker.fullName} was approved as a new worker.`,
      actorId,
      departmentId: departmentIds[0],
    });

    return worker;
  });
}
