
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PendingApprovalSection } from "@/components/approvals/pending approval-section";
import {
  requireSectionAccess,
  AuthorizationError,
} from "@/lib/permissions";

export default async function ApprovalsPage() {
  let currentUser;

  try {
    currentUser = await requireSectionAccess("approvals");
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/dashboard");
    }
    throw error;
  }

  const isAdmin = currentUser.role === "ADMIN";
  const leaderDepartmentIds = currentUser.departmentIds;

  const pendingLeaders = isAdmin
    ? await prisma.pendingLeader.findMany({
        where: {
          status: "PENDING",
        },
        include: {
          departments: {
            include: {
              department: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      })
    : [];

  const pendingWorkers = await prisma.pendingWorker.findMany({
    where: {
      status: "PENDING",
      ...(isAdmin
        ? {}
        : {
            AND: [
              {
                departments: {
                  some: {
                    departmentId: {
                      in: leaderDepartmentIds,
                    },
                  },
                },
              },
              {
                departments: {
                  every: {
                    departmentId: {
                      in: leaderDepartmentIds,
                    },
                  },
                },
              },
            ],
          }),
    },
    include: {
      departments: {
        include: {
          department: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Pending Approvals"
        description="Approve leaders and workers awaiting activation."
      />

      {isAdmin && (
        <PendingApprovalSection
          title="Pending Leaders"
          type="leader"
          approvals={pendingLeaders.map((leader) => ({
            id: leader.id,
            fullName: leader.fullName,
            username: leader.username,
            phone: leader.phone,
            departments: leader.departments,
          }))}
        />
      )}

      <PendingApprovalSection
        title="Pending Workers"
        type="worker"
        approvals={pendingWorkers.map((worker) => ({
          id: worker.id,
          fullName: worker.fullName,
          gender: worker.gender,
          phone: worker.phone,
          departments: worker.departments,
        }))}
      />
    </div>
  );
}
