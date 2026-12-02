
"use server";

import { prisma } from "@/lib/prisma";
import {
  AttendanceStatus,
  UserRole,
} from "@prisma/client";
import {
  AuthorizationError,
  requireAdmin,
  requireSectionAccess,
} from "@/lib/permissions";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function getAdminOrRedirect() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/attendance?message=unauthorized");
    }
    throw error;
  }
}

async function getAttendanceUserOrRedirect() {
  try {
    return await requireSectionAccess("attendance");
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/attendance?message=unauthorized");
    }
    throw error;
  }
}

export async function createService(formData: FormData) {
  const user = await getAdminOrRedirect();

  const title = formData.get("title")?.toString().trim();
  const date = formData.get("date")?.toString();

  if (!title || !date) {
    redirect("/attendance?message=gathering-missing-fields");
  }

  const serviceDate = new Date(date);

  if (Number.isNaN(serviceDate.getTime())) {
    redirect("/attendance?message=gathering-missing-fields");
  }

  try {
    const existingService = await prisma.service.findFirst({
      where: {
        title,
        date: serviceDate,
      },
    });

    if (existingService) {
      redirect(
        `/attendance?serviceId=${existingService.id}&message=gathering-exists`
      );
    }

    const service = await prisma.$transaction(async (tx) => {
      const createdService = await tx.service.create({
        data: {
          title,
          date: serviceDate,
          isActive: true,
          archivedAt: null,
        },
      });

      await tx.activityLog.create({
        data: {
          action: "CREATE_GATHERING",
          description: `${title} gathering was created.`,
          actorId: user.id,
        },
      });

      return createdService;
    });

    revalidatePath("/attendance");
    revalidatePath("/attendance/history");
    revalidatePath("/dashboard");

    redirect(
      `/attendance?serviceId=${service.id}&message=gathering-created`
    );
  } catch (error) {
    // Next.js redirect() throws internally. Preserve that redirect.
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      typeof error.digest === "string" &&
      error.digest.startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }

    redirect("/attendance?message=connection-error");
  }
}


export async function toggleGatheringStatus(formData: FormData) {
  const user = await getAdminOrRedirect();

  const serviceId = formData.get("serviceId")?.toString();
  const isActiveValue = formData.get("isActive")?.toString();

  if (
    !serviceId ||
    (isActiveValue !== "true" && isActiveValue !== "false")
  ) {
    redirect("/attendance?message=gathering-invalid");
  }

  const isActive = isActiveValue === "true";

  try {
    const service = await prisma.service.findUnique({
      where: { id: serviceId },
      select: {
        id: true,
        title: true,
      },
    });

    if (!service) {
      redirect("/attendance?message=gathering-not-found");
    }

    await prisma.$transaction(async (tx) => {
      await tx.service.update({
        where: { id: serviceId },
        data: {
          isActive,
          archivedAt: isActive ? null : undefined,
        },
      });

      let finalizedCount = 0;

      // When deactivating a gathering, mark every active worker
      // without an attendance record as ABSENT.
      if (!isActive) {
        const activeWorkers = await tx.worker.findMany({
          where: {
            isActive: true,
          },
          select: {
            id: true,
          },
        });

        const result = await tx.attendance.createMany({
          data: activeWorkers.map((worker) => ({
            workerId: worker.id,
            serviceId,
            status: AttendanceStatus.ABSENT,
          })),
          skipDuplicates: true,
        });

        finalizedCount = result.count;
      }

      await tx.activityLog.create({
        data: {
          action: isActive
            ? "ACTIVATE_GATHERING"
            : "DEACTIVATE_GATHERING",
          description: isActive
            ? `${service.title} gathering was activated.`
            : `${service.title} gathering was deactivated. ${finalizedCount} unmarked worker(s) were automatically marked absent.`,
          actorId: user.id,
        },
      });
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      typeof error.digest === "string" &&
      error.digest.startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }

    console.error("TOGGLE GATHERING STATUS ERROR:", error);

    redirect("/attendance?message=connection-error");
  }

  revalidatePath("/attendance");
  revalidatePath("/attendance/history");
  revalidatePath("/dashboard");
  revalidatePath("/workers");

  redirect(
    `/attendance?message=${
      isActive ? "gathering-activated" : "gathering-deactivated"
    }`
  );
}


export async function markAttendance(formData: FormData) {
  const user = await getAttendanceUserOrRedirect();

  const serviceId = formData.get("serviceId")?.toString();

  // Only workers explicitly included in the submitted form
  // will receive an attendance record.
  const workerIds = [
    ...new Set(formData.getAll("workerIds").map(String)),
  ];

  if (!serviceId) {
    redirect("/attendance?message=attendance-missing-fields");
  }

  if (workerIds.length === 0) {
    redirect(
      `/attendance?serviceId=${serviceId}&message=attendance-no-workers-marked`
    );
  }

  // Validate every submitted status before saving anything.
  const attendanceEntries: {
    workerId: string;
    status: AttendanceStatus;
  }[] = [];

  for (const workerId of workerIds) {
    const status = formData.get(`status-${workerId}`)?.toString();

    if (
      !status ||
      !Object.values(AttendanceStatus).includes(
        status as AttendanceStatus
      )
    ) {
      redirect(
        `/attendance?serviceId=${serviceId}&message=attendance-invalid-status`
      );
    }

    attendanceEntries.push({
      workerId,
      status: status as AttendanceStatus,
    });
  }

  try {
    const service = await prisma.service.findUnique({
      where: { id: serviceId },
      select: {
        id: true,
        title: true,
        isActive: true,
        archivedAt: true,
      },
    });

    if (!service || service.archivedAt !== null) {
      redirect("/attendance?message=gathering-not-found");
    }

    if (!service.isActive) {
      redirect(
        `/attendance?serviceId=${serviceId}&message=gathering-inactive`
      );
    }

    // Verify that every submitted worker is active and,
    // for leaders, belongs to at least one assigned active department.
    const workerWhere = {
      id: { in: workerIds },
      isActive: true,
      ...(user.role === UserRole.DEPARTMENT_LEADER
        ? {
          departments: {
            some: {
              departmentId: { in: user.departmentIds },
              department: {
                isActive: true,
              },
            },
          },
        }
        : {}),
    };

    const eligibleWorkers = await prisma.worker.findMany({
      where: workerWhere,
      select: {
        id: true,
      },
    });

    if (eligibleWorkers.length !== workerIds.length) {
      redirect(
        `/attendance?serviceId=${serviceId}&message=attendance-invalid-workers`
      );
    }

    // Central attendance: one record per worker per gathering.
    // Omitted workers are not changed or deleted.
    await prisma.$transaction(async (tx) => {
      for (const entry of attendanceEntries) {
        await tx.attendance.upsert({
          where: {
            workerId_serviceId: {
              workerId: entry.workerId,
              serviceId,
            },
          },
          update: {
            status: entry.status,
            markedBy: user.id,
          },
          create: {
            workerId: entry.workerId,
            serviceId,
            status: entry.status,
            markedBy: user.id,
          },
        });
      }

      await tx.activityLog.create({
        data: {
          action: "MARK_ATTENDANCE",
          description: `Attendance marked for ${attendanceEntries.length} worker(s) during ${service.title}.`,
          actorId: user.id,
        },
      });
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      typeof error.digest === "string" &&
      error.digest.startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }
    console.error("MARK ATTENDANCE ERROR:", error);
    redirect(
      `/attendance?serviceId=${serviceId}&message=connection-error`
    );
  }

  revalidatePath("/attendance");
  revalidatePath("/attendance/history");
  revalidatePath("/dashboard");
  revalidatePath("/workers");


  redirect(
    `/attendance?serviceId=${serviceId}&message=attendance-saved`
  );
}
