
"use client";

import { useState } from "react";
import { AttendanceStatus } from "@prisma/client";
import { markAttendance } from "@/actions/attendance.actions";
import { useFormStatus } from "react-dom";

type AttendanceTableProps = {
  selectedServiceId?: string;
  workers: {
    id: string;
    fullName: string;
    phone: string | null;
  }[];
  existingAttendance: {
    workerId: string;
    status: AttendanceStatus;
  }[];
};

const WORKERS_PER_PAGE = 10;

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "Saving..." : "Save Attendance"}
    </button>
  );
}

export function AttendanceTable({
  selectedServiceId,
  workers,
  existingAttendance,
}: AttendanceTableProps) {
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  // Only statuses deliberately selected during this session
  // are submitted. Existing attendance does not preselect a status.
  const [selectedStatuses, setSelectedStatuses] = useState<
    Record<string, AttendanceStatus>
  >({});

  const existingAttendanceMap = new Map(
    existingAttendance.map((item) => [item.workerId, item.status])
  );

  const filteredWorkers = workers.filter((worker) => {
    const searchTerm = search.trim().toLowerCase();

    return (
      worker.fullName.toLowerCase().includes(searchTerm) ||
      (worker.phone ?? "").toLowerCase().includes(searchTerm)
    );
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredWorkers.length / WORKERS_PER_PAGE)
  );

  const startIndex = (currentPage - 1) * WORKERS_PER_PAGE;

  const paginatedWorkers = filteredWorkers.slice(
    startIndex,
    startIndex + WORKERS_PER_PAGE
  );

  function updateStatus(
    workerId: string,
    status: AttendanceStatus | ""
  ) {
    setSelectedStatuses((previous) => {
      const updated = { ...previous };

      if (status === "") {
        delete updated[workerId];
      } else {
        updated[workerId] = status;
      }

      return updated;
    });
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="mb-6">
        <h2 className="text-base font-bold text-card-foreground sm:text-lg">
          Attendance Sheet
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          {workers.length} active worker(s) available.
        </p>

        <p className="mt-1 text-xs text-muted-foreground">
          {existingAttendance.length} worker(s) already have saved attendance.
        </p>

        <p className="mt-1 text-xs font-medium text-primary">
          {Object.keys(selectedStatuses).length} worker(s) selected for saving.
        </p>
      </div>

      {!selectedServiceId ? (
        <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-600 dark:text-amber-400">
          Please create or select a gathering first.
        </p>
      ) : workers.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground">
          No active workers are available for attendance marking.
        </p>
      ) : (
        <form action={markAttendance} className="space-y-4">
          <input type="hidden" name="serviceId" value={selectedServiceId} />

          {/* Submit every selected worker, including selections on other pages. */}
          {Object.entries(selectedStatuses).map(([workerId, status]) => (
            <div key={workerId}>
              <input type="hidden" name="workerIds" value={workerId} />
              <input
                type="hidden"
                name={`status-${workerId}`}
                value={status}
              />
            </div>
          ))}

          {/* Search */}
          <div>
            <label
              htmlFor="attendance-search"
              className="mb-2 block text-sm font-semibold text-card-foreground"
            >
              Search workers
            </label>

            <input
              id="attendance-search"
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by name or phone number..."
              className="min-h-11 w-full rounded-xl border border-input bg-background px-4 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/10"
            />
          </div>

          {/* Worker list */}
          <div className="space-y-3">
            {paginatedWorkers.length === 0 ? (
              <p className="rounded-xl border border-border bg-muted p-6 text-center text-sm text-muted-foreground">
                No workers match your search.
              </p>
            ) : (
              paginatedWorkers.map((worker) => {
                const previousStatus = existingAttendanceMap.get(worker.id);
                const selectedStatus = selectedStatuses[worker.id] ?? "";

                return (
                  <div
                    key={worker.id}
                    className="rounded-2xl border border-border bg-background p-3"
                  >
                    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-bold text-card-foreground">
                          {worker.fullName}
                        </p>

                        <p className="text-sm text-muted-foreground">
                          {worker.phone || "No phone number"}
                        </p>

                        <a
                          href={`/workers/${worker.id}`}
                          className="mt-1 inline-block text-xs font-bold text-primary hover:underline"
                        >
                          View profile
                        </a>
                      </div>

                      {previousStatus ? (
                        <span className="w-fit rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          Previously saved: {previousStatus}
                        </span>
                      ) : (
                        <span className="w-fit rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                          Not yet marked
                        </span>
                      )}
                    </div>

                    <div className="w-full sm:w-56">
                      <label
                        htmlFor={`attendance-${worker.id}`}
                        className="mb-1 block text-xs font-medium text-muted-foreground"
                      >
                        Attendance status
                      </label>

                      <select
                        id={`attendance-${worker.id}`}
                        value={selectedStatus}
                        onChange={(event) =>
                          updateStatus(
                            worker.id,
                            event.target.value as AttendanceStatus | ""
                          )
                        }
                        className="w-full rounded-xl border border-input bg-card px-4 py-2 text-sm text-card-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
                      >
                        <option value="">Not marked</option>
                        <option value="PRESENT">Present</option>
                        <option value="LATE">Late</option>
                        <option value="ABSENT">Absent</option>
                        <option value="EXCUSED">Excused</option>
                      </select>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination */}
          {filteredWorkers.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Showing {startIndex + 1}–
                {Math.min(
                  startIndex + WORKERS_PER_PAGE,
                  filteredWorkers.length
                )}{" "}
                of {filteredWorkers.length} workers
              </p>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() =>
                    setCurrentPage((page) => Math.max(1, page - 1))
                  }
                  className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-card-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="text-sm font-semibold text-card-foreground">
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() =>
                    setCurrentPage((page) =>
                      Math.min(totalPages, page + 1)
                    )
                  }
                  className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-card-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          <SubmitButton />

          <p className="text-center text-xs text-muted-foreground">
            Only workers with a selected attendance status will be saved.
            Your selections remain intact when you search or change pages.
            Previously saved attendance for unselected workers remains unchanged.
          </p>
        </form>
      )}
    </section>
  );
}
