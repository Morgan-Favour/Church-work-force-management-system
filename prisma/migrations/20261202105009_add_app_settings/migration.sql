-- CreateTable
CREATE TABLE "AppSettings" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "leadersAccessEnabled" BOOLEAN NOT NULL DEFAULT true,
    "workersAccessEnabled" BOOLEAN NOT NULL DEFAULT true,
    "attendanceAccessEnabled" BOOLEAN NOT NULL DEFAULT true,
    "approvalsAccessEnabled" BOOLEAN NOT NULL DEFAULT true,
    "departmentsAccessEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);
