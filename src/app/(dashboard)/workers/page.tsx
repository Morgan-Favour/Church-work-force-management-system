
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { WorkerList } from "@/components/workers/worker-list";
import { WorkersPageActions } from "@/components/workers/workers-page-actions";
import {
  requireSectionAccess,
  AuthorizationError,
} from "@/lib/permissions";

export default async function WorkersPage() {
  let currentUser;

  try {
    currentUser = await requireSectionAccess("workers");
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/dashboard");
    }
    throw error;
  }

  const isAdmin = currentUser.role === "ADMIN";
  const leaderDepartmentIds = currentUser.departmentIds;

  const departments = await prisma.department.findMany({
    where: isAdmin
      ? { isActive: true }
      : {
        id: { in: leaderDepartmentIds },
        isActive: true,
      },
    select: {
      id: true,
      name: true,
    },
    orderBy: { name: "asc" },
  });

  const workerWhere = isAdmin
    ? {}
    : {
      departments: {
        some: {
          departmentId: { in: leaderDepartmentIds },
        },
      },
    };

  const workers = await prisma.worker.findMany({
    where: workerWhere,
    select: {
      id: true,
      fullName: true,
      phone: true,
      isActive: true,
      departments: {
        select: {
          id: true,
          department: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manage Church Workers"
        description={
          isAdmin
            ? "Add workers and assign them to one or more departments."
            : "Add and manage workers in the departments you lead."
        }
      />

      <section className="space-y-6">
        <WorkersPageActions
          departments={departments}
          isAdmin={isAdmin}
        />

        <WorkerList
          workers={workers}
          isAdmin={isAdmin}
          visibleDepartmentIds={
            isAdmin ? undefined : leaderDepartmentIds
          }
        />
      </section>
    </div>
  );
}
