
"use server";

import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/permissions";
import { revalidatePath } from "next/cache";

export type AppSettingsInput = {
  leadersAccessEnabled: boolean;
  workersAccessEnabled: boolean;
  attendanceAccessEnabled: boolean;
  approvalsAccessEnabled: boolean;
  departmentsAccessEnabled: boolean;
};

export async function updateAppSettings(
  input: AppSettingsInput
) {
  await requireAdmin();

  const keys: (keyof AppSettingsInput)[] = [
    "leadersAccessEnabled",
    "workersAccessEnabled",
    "attendanceAccessEnabled",
    "approvalsAccessEnabled",
    "departmentsAccessEnabled",
  ];

  // Validate the input on the server as well.
  for (const key of keys) {
    if (typeof input?.[key] !== "boolean") {
      return {
        error: "Invalid settings submitted. Please try again.",
      };
    }
  }

  await prisma.appSettings.upsert({
    where: { id: "global" },
    update: input,
    create: {
      id: "global",
      ...input,
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
  revalidatePath("/workers");
  revalidatePath("/attendance");
  revalidatePath("/approvals");
  revalidatePath("/my-department");

  return {
    success: "Application access settings saved successfully.",
  };
}
