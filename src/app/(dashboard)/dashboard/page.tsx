
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { Building2, Users, UserRoundCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { SectionCard } from "@/components/ui/section-card";
import { QuickActionsCard } from "@/components/dashboard/quick-actions-card";
import { RecentActivityCard } from "@/components/dashboard/recent-activity-card";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);

  if (!session) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  const leaderDepartmentIds = session.user.departmentIds || [];

  // Recent activity (lightweight)
  const recentActivities = await prisma.activityLog.findMany({
    where: isAdmin
      ? {}
      : { departmentId: { in: leaderDepartmentIds } },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  // ====================== LEADER DASHBOARD ======================
  if (!isAdmin) {
    const [departments, workerCount] = await Promise.all([
      prisma.department.findMany({
        where: {
          id: { in: leaderDepartmentIds },
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          _count: { select: { workers: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.worker.count({
        where: {
          isActive: true,
          departments: {
            some: {
              departmentId: { in: leaderDepartmentIds },
              department: { isActive: true },
            },
          },
        },
      }),
    ]);

    return (
      <div className="space-y-6">
        <PageHeader
          title={`Welcome, ${session.user.name}`}
          description="You can manage all departments assigned to your leadership account."
        />

        <section className="grid gap-4 sm:grid-cols-2">
          <StatCard
            label="Departments Led"
            value={departments.length}
            icon={Building2}
            href="/my-department"
          />
          <StatCard
            label="Total Workers"
            value={workerCount}
            icon={Users}
            href="/workers"
          />
        </section>

        <SectionCard
          title="My Departments"
          description="Departments currently assigned to you as a leader."
        >
          {departments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active department assigned.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {departments.map((department) => (
                <div
                  key={department.id}
                  className="rounded-2xl border border-border bg-muted/50 p-4 transition-colors hover:bg-muted"
                >
                  <h3 className="font-bold text-card-foreground">
                    {department.name}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {department._count.workers} worker(s)
                  </p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <section className="grid gap-4 lg:grid-cols-3">
          <RecentActivityCard activities={recentActivities} />
          <QuickActionsCard
            actions={[
              { label: "View Workers", href: "/workers", primary: true },
              { label: "Mark Attendance", href: "/attendance" },
            ]}
          />
        </section>
      </div>
    );
  }

  // ====================== ADMIN DASHBOARD ======================
  const [departmentCount, workerCount, leaderCount] = await Promise.all([
    prisma.department.count(),
    prisma.worker.count(),
    prisma.user.count({ where: { role: "DEPARTMENT_LEADER" } }),
  ]);

  // Department attendance analytics.
  // Attendance is central, so we calculate each department's rate
  // through the attendance records of its worker memberships.
  const departmentStats = await prisma.department.findMany({
    select: {
      id: true,
      name: true,
      workers: {
        select: {
          worker: {
            select: {
              attendance: {
                select: {
                  status: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const departmentAnalytics = departmentStats.map((department) => {
    const attendanceRecords = department.workers.flatMap(
      (membership) => membership.worker.attendance
    );

    const total = attendanceRecords.length;

    const positive = attendanceRecords.filter(
      (attendance) =>
        attendance.status === "PRESENT" ||
        attendance.status === "LATE"
    ).length;

    return {
      id: department.id,
      name: department.name,
      rate: total > 0 ? Math.round((positive / total) * 100) : 0,
    };
  });

  const bestDepartment = departmentAnalytics.sort(
    (a, b) => b.rate - a.rate
  )[0];

  // Most active worker using their central attendance records.
  const workerStats = await prisma.worker.findMany({
    select: {
      id: true,
      fullName: true,
      attendance: {
        select: {
          status: true,
        },
      },
    },
  });

  const workerAnalytics = workerStats.map((worker) => {
    const total = worker.attendance.length;

    const positive = worker.attendance.filter(
      (attendance) =>
        attendance.status === "PRESENT" ||
        attendance.status === "LATE"
    ).length;

    return {
      id: worker.id,
      name: worker.fullName,
      rate: total > 0 ? Math.round((positive / total) * 100) : 0,
    };
  });

  const topWorker = workerAnalytics.sort(
    (a, b) => b.rate - a.rate
  )[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workforce Dashboard"
        description="Manage departments, workers, leaders, attendance, and accountability from one place."
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Total Workers"
          value={workerCount}
          icon={Users}
          href="/workers"
        />
        <StatCard
          label="Departments"
          value={departmentCount}
          icon={Building2}
          href="/departments"
        />
        <StatCard
          label="Leaders"
          value={leaderCount}
          icon={UserRoundCheck}
          href="/leaders"
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <StatCard
          label="Best Performing Department"
          value={bestDepartment?.name || "N/A"}
          helper={`Attendance Rate: ${bestDepartment?.rate || 0}%`}
          icon={Building2}
          href={
            bestDepartment?.id
              ? `/departments/${bestDepartment.id}`
              : "/departments"
          }
        />
        <StatCard
          label="Most Active Worker"
          value={topWorker?.name || "N/A"}
          helper={`Attendance Rate: ${topWorker?.rate || 0}%`}
          icon={Users}
          href={
            topWorker?.id
              ? `/workers/${topWorker.id}`
              : "/workers"
          }
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <RecentActivityCard activities={recentActivities} />
        <QuickActionsCard
          actions={[
            { label: "Add Department", href: "/departments", primary: true },
            { label: "Add Worker", href: "/workers" },
            { label: "Mark Attendance", href: "/attendance" },
          ]}
        />
      </section>
    </div>
  );
}
