-- DropForeignKey
ALTER TABLE "Attendance"
DROP CONSTRAINT "Attendance_departmentId_fkey";

-- DropIndex
DROP INDEX "Attendance_workerId_serviceId_departmentId_key";

-- AlterTable
ALTER TABLE "Attendance"
DROP COLUMN "departmentId";

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_workerId_serviceId_key"
ON "Attendance"("workerId", "serviceId");