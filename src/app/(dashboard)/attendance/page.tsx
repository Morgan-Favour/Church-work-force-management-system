
import { prisma } from "@/lib/prisma";
import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import Link from "next/link";

import {
  AuthorizationError,
  requireSectionAccess,
} from "@/lib/permissions";

import { PageHeader } from "@/components/ui/page-header";
import { CreateGatheringForm } from "@/components/attendance/create-gathering-form";
import { AttendanceTable } from "@/components/attendance/attendance-table";


function AttendanceMessage({ message }: { message?: string }) {
  if (!message) return null;

  const messages: Record<string, { text: string; success: boolean }> = {
    "attendance-saved": {
      text: "Attendance was saved successfully.",
      success: true,
    },
    "attendance-no-workers-marked": {
      text: "Please select an attendance status for at least one worker.",
      success: false,
    },
    "attendance-invalid-status": {
      text: "One or more attendance statuses are invalid.",
      success: false,
    },
    "attendance-invalid-workers": {
      text: "Some selected workers are inactive or outside your department access.",
      success: false,
    },
    "connection-error": {
      text: "Something went wrong while saving. Please check the server logs and try again.",
      success: false,
    },
    "gathering-inactive": {
      text: "This gathering is inactive.",
      success: false,
    },
    "gathering-not-found": {
      text: "The selected gathering could not be found.",
      success: false,
    },
    unauthorized: {
      text: "You are not authorized to perform this action.",
      success: false,
    },
  };

  const result = messages[message];

  if (!result) return null;

  return (
    <div
      role="alert"
      className={`rounded-xl border p-4 text-sm font-medium ${
        result.success
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          : "border-destructive/30 bg-destructive/10 text-destructive"
      }`}
    >
      {result.text}
    </div>
  );
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    serviceId?: string;
    message?: string;
  }>;
}) {
  let currentUser;

  try {
    currentUser = await requireSectionAccess("attendance");
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/dashboard");
    }

    throw error;
  }

  const params = await searchParams;

  const isAdmin = currentUser.role === UserRole.ADMIN;
  const leaderDepartmentIds = currentUser.departmentIds;

  // Only active, non-archived gatherings are available for marking.
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      archivedAt: null,
    },
    orderBy: {
      date: "desc",
    },
    select: {
      id: true,
      title: true,
      date: true,
    },
  });

  const selectedServiceId = services.some(
    (service) => service.id === params.serviceId
  )
    ? params.serviceId
    : services[0]?.id;

  // Admins see all active workers.
  // Leaders see workers belonging to at least one of their assigned
  // active departments. Prisma returns each worker only once.
  const workers = selectedServiceId
    ? await prisma.worker.findMany({
        where: {
          isActive: true,
          ...(isAdmin
            ? {}
            : {
                departments: {
                  some: {
                    departmentId: {
                      in: leaderDepartmentIds,
                    },
                    department: {
                      isActive: true,
                    },
                  },
                },
              }),
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
        },
        orderBy: {
          fullName: "asc",
        },
      })
    : [];

  // Attendance is central: one record per worker per gathering.
  const existingAttendance =
    selectedServiceId && workers.length > 0
      ? await prisma.attendance.findMany({
          where: {
            serviceId: selectedServiceId,
            workerId: {
              in: workers.map((worker) => worker.id),
            },
          },
          select: {
            workerId: true,
            status: true,
          },
        })
      : [];

  const markedCount = existingAttendance.length;
  const totalWorkers = workers.length;

  const attendanceStatus =
    totalWorkers === 0
      ? "No workers"
      : markedCount === 0
        ? "Not marked"
        : markedCount < totalWorkers
          ? "Partially marked"
          : "Marked";

  const attendanceStatusClass =
    attendanceStatus === "Marked"
      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : attendanceStatus === "Partially marked"
        ? "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "border-border bg-muted/50 text-muted-foreground";

  const formatDate = (date: Date) =>
    date.toLocaleDateString("en-NG", {
      timeZone: "Africa/Lagos",
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mark Attendance"
        description={
          isAdmin
            ? "Create gatherings and mark attendance for all active workers in one place."
            : "Mark attendance for workers belonging to the departments you lead."
        }
        action={
          <div className="flex flex-col gap-3 sm:flex-row sm:gap-2">
            <Link
              href="/attendance/history"
              className="rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold text-card-foreground shadow-sm transition hover:bg-muted"
            >
              View History
            </Link>

            {isAdmin && (
              <Link
                href="/attendance/gatherings"
                className="rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold text-card-foreground shadow-sm transition hover:bg-muted"
              >
                Manage Gatherings
              </Link>
            )}
          </div>
        }
      />
      <AttendanceMessage message={params.message} />

      {isAdmin && <CreateGatheringForm message={params.message} />}

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="serviceId"
              className="mb-2 block text-sm font-semibold text-card-foreground"
            >
              Select Gathering
            </label>

            <form
              action="/attendance"
              method="GET"
              className="flex flex-col gap-3 sm:flex-row"
            >
              <select
                id="serviceId"
                name="serviceId"
                defaultValue={selectedServiceId ?? ""}
                required
                disabled={services.length === 0}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-4 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
              >
                {services.length === 0 ? (
                  <option value="">No active gatherings available</option>
                ) : (
                  services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.title} — {formatDate(service.date)}
                    </option>
                  ))
                )}
              </select>

              <button
                type="submit"
                disabled={services.length === 0}
                className="min-h-11 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Load Gathering
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-border bg-background px-4 py-3">
            <p className="text-xs text-muted-foreground">
              Attendance progress
            </p>
            <p className="mt-1 text-sm font-bold text-card-foreground">
              {markedCount} of {totalWorkers} workers marked
            </p>
            <span
              className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${attendanceStatusClass}`}
            >
              {attendanceStatus}
            </span>
          </div>
        </div>
      </section>

      {!selectedServiceId ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <h2 className="font-semibold text-card-foreground">
            No gathering available
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {isAdmin
              ? "Create a gathering before marking attendance."
              : "There are currently no active gatherings available for attendance marking."}
          </p>
        </div>
      ) : (
        <AttendanceTable
          selectedServiceId={selectedServiceId}
          workers={workers}
          existingAttendance={existingAttendance}
        />
      )}
    </div>
  );
}
