
"use server";

import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity-log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  requireAdmin,
  requireSectionAccess,
} from "@/lib/permissions";

import {
  createWorkerInviteService,
  registerWorkerService,
  approveWorkerService,
  rejectWorkerService,
} from "@/services/worker";

type ActionResult = {
  error?: string;
  success?: string;
  inviteLink?: string;
};

function getDepartmentIds(formData: FormData) {
  return [
    ...new Set(
      formData
        .getAll("departmentIds")
        .map((value) => String(value).trim())
        .filter(Boolean)
    ),
  ];
}

async function validateActiveDepartments(departmentIds: string[]) {
  if (departmentIds.length === 0) return false;

  const departments = await prisma.department.findMany({
    where: {
      id: { in: departmentIds },
      isActive: true,
    },
    select: { id: true },
  });

  return departments.length === departmentIds.length;
}

export async function createWorker(
  formData: FormData
): Promise<ActionResult> {
  const user = await requireSectionAccess("workers");

  const fullName = formData.get("fullName")?.toString().trim();
  const phone = formData.get("phone")?.toString().trim();
  const gender = formData.get("gender")?.toString().trim();
  const departmentIds = getDepartmentIds(formData);

  if (!fullName || !phone || departmentIds.length === 0) {
    return {
      error:
        "Please enter the worker's name, phone number, and select at least one department.",
    };
  }

  if (!/^[a-zA-Z\s-]+$/.test(fullName)) {
    return {
      error: "Full name can only contain letters, spaces, and hyphens.",
    };
  }

  if (!/^\d{11,15}$/.test(phone)) {
    return {
      error:
        "Phone number must contain only numbers and must be 11 to 15 digits.",
    };
  }

  try {
    if (
      user.role !== "ADMIN" &&
      departmentIds.some((id) => !user.departmentIds.includes(id))
    ) {
      return {
        error: "You can only add workers to departments you lead.",
      };
    }

    const departmentsAreValid =
      await validateActiveDepartments(departmentIds);

    if (!departmentsAreValid) {
      return {
        error: "One or more selected departments are invalid or inactive.",
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      let worker = await tx.worker.findUnique({
        where: { phone },
      });

      const profileReused = Boolean(worker);

      if (!worker) {
        worker = await tx.worker.create({
          data: {
            fullName,
            phone,
            gender: gender || null,
          },
        });
      }

      await tx.workerDepartment.createMany({
        data: departmentIds.map((departmentId) => ({
          workerId: worker.id,
          departmentId,
        })),
        skipDuplicates: true,
      });

      await logActivity(tx, {
        action: "CREATE_WORKER",
        description: profileReused
          ? `${worker.fullName}'s existing profile was assigned to additional department(s).`
          : `${worker.fullName} was added as a worker.`,
        actorId: user.id,
        departmentId: departmentIds[0],
      });

      return { worker, profileReused };
    });

    revalidatePath("/workers");
    revalidatePath(`/workers/${result.worker.id}`);
    revalidatePath("/dashboard");

    return {
      success: result.profileReused
        ? "Existing worker profile found. Department membership(s) added successfully."
        : "Worker added successfully.",
    };
  } catch (error) {
    console.error("Create worker error:", error);

    return {
      error:
        "Could not save worker. Please check the details and try again.",
    };
  }
}

export async function updateWorker(
  formData: FormData
): Promise<ActionResult> {
  const user = await requireSectionAccess("workers");

  const workerId = formData.get("workerId")?.toString();
  const fullName = formData.get("fullName")?.toString().trim();
  const phone = formData.get("phone")?.toString().trim();
  const gender = formData.get("gender")?.toString().trim();
  const departmentIds = getDepartmentIds(formData);

  if (!workerId || !fullName || !phone || departmentIds.length === 0) {
    return {
      error:
        "Please fill in all required fields and select at least one department.",
    };
  }

  if (!/^[a-zA-Z\s-]+$/.test(fullName)) {
    return {
      error: "Full name can only contain letters, spaces, and hyphens.",
    };
  }

  if (!/^\d{11,15}$/.test(phone)) {
    return {
      error:
        "Phone number must contain only numbers and must be 11 to 15 digits.",
    };
  }

  try {
    const existingWorker = await prisma.worker.findUnique({
      where: { id: workerId },
      include: {
        departments: {
          select: { departmentId: true },
        },
      },
    });

    if (!existingWorker) {
      return { error: "Worker not found." };
    }

    const existingDepartmentIds = existingWorker.departments.map(
      (item) => item.departmentId
    );

    if (user.role !== "ADMIN") {
      const managesWorker = existingDepartmentIds.some((id) =>
        user.departmentIds.includes(id)
      );

      if (!managesWorker) {
        return {
          error: "You do not have permission to update this worker.",
        };
      }

      const allowedDepartmentIds = new Set([
        ...existingDepartmentIds,
        ...user.departmentIds,
      ]);

      if (
        departmentIds.some((id) => !allowedDepartmentIds.has(id))
      ) {
        return {
          error:
            "You can only add memberships to departments you lead. Existing memberships cannot be removed.",
        };
      }
    }

    const newDepartmentIds = departmentIds.filter(
      (id) => !existingDepartmentIds.includes(id)
    );

    const departmentsToValidate =
      user.role === "ADMIN" ? departmentIds : newDepartmentIds;

    if (
      departmentsToValidate.length > 0 &&
      !(await validateActiveDepartments(departmentsToValidate))
    ) {
      return {
        error: "One or more selected departments are invalid or inactive.",
      };
    }

    await prisma.$transaction(async (tx) => {
      const existingPhoneOwner = await tx.worker.findUnique({
        where: { phone },
      });

      if (existingPhoneOwner && existingPhoneOwner.id !== workerId) {
        throw new Error(
          `${existingPhoneOwner.fullName} already uses this phone number.`
        );
      }

      const worker = await tx.worker.update({
        where: { id: workerId },
        data: {
          fullName,
          phone,
          gender: gender || null,
        },
      });

      await tx.workerDepartment.createMany({
        data: newDepartmentIds.map((departmentId) => ({
          workerId,
          departmentId,
        })),
        skipDuplicates: true,
      });

      await logActivity(tx, {
        action: "UPDATE_WORKER",
        description: `${worker.fullName}'s profile was updated.`,
        actorId: user.id,
        departmentId:
          departmentIds[0] || existingDepartmentIds[0],
      });
    });

    revalidatePath("/workers");
    revalidatePath(`/workers/${workerId}`);
    revalidatePath("/dashboard");

    return {
      success:
        "Worker updated successfully. Existing department memberships were preserved.",
    };
  } catch (error) {
    console.error("Update worker error:", error);

    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not update worker. Please try again.",
    };
  }
}

export async function deactivateWorker(formData: FormData) {
  const user = await requireAdmin();

  const workerId = formData.get("workerId")?.toString();

  if (!workerId) {
    throw new Error("Missing worker ID.");
  }

  await prisma.$transaction(async (tx) => {
    const worker = await tx.worker.update({
      where: { id: workerId },
      data: { isActive: false },
    });

    await logActivity(tx, {
      action: "DEACTIVATE_WORKER",
      description: `${worker.fullName} was deactivated as a worker.`,
      actorId: user.id,
    });
  });

  revalidatePath("/workers");
  revalidatePath(`/workers/${workerId}`);
  revalidatePath("/dashboard");
}

export async function reactivateWorker(formData: FormData) {
  const user = await requireAdmin();

  const workerId = formData.get("workerId")?.toString();

  if (!workerId) {
    throw new Error("Missing worker ID.");
  }

  await prisma.$transaction(async (tx) => {
    const worker = await tx.worker.update({
      where: { id: workerId },
      data: { isActive: true },
    });

    await logActivity(tx, {
      action: "REACTIVATE_WORKER",
      description: `${worker.fullName} was reactivated as a worker.`,
      actorId: user.id,
    });
  });

  revalidatePath("/workers");
  revalidatePath(`/workers/${workerId}`);
  revalidatePath("/dashboard");
}

export async function createWorkerInvite(
  formData: FormData
): Promise<ActionResult> {
  const user = await requireAdmin();

  const departmentIds = getDepartmentIds(formData);

  if (departmentIds.length === 0) {
    return {
      error: "Please select at least one department.",
    };
  }

  const departmentsAreValid =
    await validateActiveDepartments(departmentIds);

  if (!departmentsAreValid) {
    return {
      error: "One or more selected departments are invalid or inactive.",
    };
  }

  return createWorkerInviteService({
    createdById: user.id,
    departmentIds,
  });
}

// Public action: invitees must be able to complete registration
// without having an account or an active session.
export async function completeWorkerRegistration(formData: FormData) {
  const token = formData.get("token")?.toString() ?? "";
  const fullName = formData.get("fullName")?.toString() ?? "";
  const phone = formData.get("phone")?.toString() ?? "";
  const gender = formData.get("gender")?.toString() ?? "";

  await registerWorkerService({
    token,
    fullName,
    phone,
    gender,
  });

  revalidatePath("/approvals");

  redirect("/invite/worker/success");
}

export async function approveWorker(formData: FormData) {
  const user = await requireSectionAccess("approvals");

  const pendingWorkerId = formData.get("pendingWorkerId")?.toString();

  if (!pendingWorkerId) {
    throw new Error("Missing pendingWorkerId.");
  }

  await approveWorkerService(
    pendingWorkerId,
    user.id,
    user.role === "ADMIN" ? undefined : user.departmentIds
  );

  revalidatePath("/workers");
  revalidatePath("/approvals");
  revalidatePath("/dashboard");
}

export async function rejectWorker(formData: FormData) {
  const user = await requireSectionAccess("approvals");

  const pendingWorkerId = formData.get("pendingWorkerId")?.toString();

  if (!pendingWorkerId) {
    throw new Error("Missing pendingWorkerId.");
  }

  await rejectWorkerService(
    pendingWorkerId,
    user.id,
    user.role === "ADMIN" ? undefined : user.departmentIds
  );

  revalidatePath("/approvals");
}
