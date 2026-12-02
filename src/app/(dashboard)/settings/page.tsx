
import { redirect } from "next/navigation";
import {
  AuthorizationError,
  requireAdmin,
} from "@/lib/permissions";
import { getAppSettings } from "@/lib/app-settings";
import { LeaderAccessSettings } from "@/components/settings/leader-access-settings";

export default async function SettingsPage() {
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/dashboard");
    }

    throw error;
  }

  const settings = await getAppSettings();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">
          Administration
        </p>

        <h1 className="mt-1 text-2xl font-bold text-card-foreground sm:text-3xl">
          Application Settings
        </h1>

        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Manage department leaders access to the workforce application.
        </p>
      </div>

      <LeaderAccessSettings
        initialSettings={{
          leadersAccessEnabled: settings.leadersAccessEnabled,
          workersAccessEnabled: settings.workersAccessEnabled,
          attendanceAccessEnabled: settings.attendanceAccessEnabled,
          approvalsAccessEnabled: settings.approvalsAccessEnabled,
          departmentsAccessEnabled: settings.departmentsAccessEnabled,
        }}
      />
    </div>
  );
}
