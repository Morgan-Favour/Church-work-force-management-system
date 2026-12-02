"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateAppSettings, type AppSettingsInput } from "@/actions/app-settings.actions";
import {
  Save,
  ShieldCheck,
  Users,
  ClipboardCheck,
  CheckCircle2,
  Building2,
  Loader2,
} from "lucide-react";

type Props = {
  initialSettings: AppSettingsInput;
};

type ToggleSwitchProps = {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  ariaLabel: string;
};

function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${
        checked ? "bg-primary" : "bg-muted"
      }`}
    >
      <span
        className={`pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? "translate-x-[24px]" : "translate-x-[4px]"
        }`}
      />
    </button>
  );
}

const settingsOptions = [
  {
    key: "workersAccessEnabled",
    title: "Workers",
    description:
      "Allow department leaders to access and manage workers within their assigned departments.",
    icon: Users,
  },
  {
    key: "attendanceAccessEnabled",
    title: "Attendance",
    description: "Allow department leaders to access the attendance section.",
    icon: ClipboardCheck,
  },
  {
    key: "approvalsAccessEnabled",
    title: "Approvals",
    description:
      "Allow department leaders to access eligible pending worker registrations.",
    icon: CheckCircle2,
  },
  {
    key: "departmentsAccessEnabled",
    title: "Departments",
    description:
      "Allow department leaders to view their assigned departments.",
    icon: Building2,
  },
] as const;

export function LeaderAccessSettings({ initialSettings }: Props) {
  const [settings, setSettings] =
    useState<AppSettingsInput>(initialSettings);

  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  function toggleSetting(key: keyof AppSettingsInput) {
    setSettings((current: AppSettingsInput) => ({
      ...current,
      [key]: !current[key],
    }));

    setMessage("");
    setError("");
  }

  function handleSave() {
    setMessage("");
    setError("");

    startTransition(async () => {
      try {
        const result = await updateAppSettings(settings);

        if (result.error) {
          setError(result.error);
          return;
        }

        setMessage(result.success ?? "Settings saved.");
        router.refresh();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not save settings. Please try again."
        );
      }
    });
  }

  const masterDisabled = !settings.leadersAccessEnabled;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3.5 sm:gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck size={24} />
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-card-foreground">
              Master Leader Access
            </h2>

            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Control whether department leaders can access the workforce
              application. Turning this off blocks their application access
              without deactivating their accounts.
            </p>

            <div className="mt-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-card-foreground">
                  Allow leader access
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  {settings.leadersAccessEnabled
                    ? "Leaders can access enabled sections."
                    : "All department leaders are blocked."}
                </p>
              </div>

              <ToggleSwitch
                checked={settings.leadersAccessEnabled}
                onChange={() => toggleSetting("leadersAccessEnabled")}
                ariaLabel="Allow leader access"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="font-bold text-card-foreground">
            Individual Section Access
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose which parts of the application department leaders can access.
          </p>
        </div>

        <div className="divide-y divide-border">
          {settingsOptions.map((option) => {
            const Icon = option.icon;
            const enabled = settings[option.key];

            return (
              <div
                key={option.key}
                className={`flex items-center gap-3.5 py-5 first:pt-0 last:pb-0 sm:gap-4 ${
                  masterDisabled ? "opacity-50" : ""
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <Icon size={20} />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-card-foreground">
                    {option.title}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {option.description}
                  </p>
                </div>

                <ToggleSwitch
                  checked={enabled}
                  disabled={masterDisabled}
                  onChange={() => toggleSetting(option.key)}
                  ariaLabel={`Allow leader access to ${option.title}`}
                />
              </div>
            );
          })}
        </div>

        {masterDisabled && (
          <p className="mt-5 rounded-xl bg-muted p-3 text-xs leading-5 text-muted-foreground">
            Individual section settings are temporarily unavailable while
            master leader access is disabled. Their saved values are preserved.
          </p>
        )}
      </section>

      {message && (
        <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-400">
          {message}
        </p>
      )}

      {error && (
        <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className="flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <Save size={18} />
          )}
          {isPending ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </div>
  );
}