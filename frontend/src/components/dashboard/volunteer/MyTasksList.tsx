"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuRotateCcw } from "react-icons/lu";
import { setMyVolunteerTaskDoneAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Notice } from "@/components/ui";
import type { ApiVolunteerTask } from "@/lib/api";

const PRIORITY_TONE = {
  HIGH: "error",
  MEDIUM: "warning",
  LOW: "neutral",
} as const;

/** Real admin-assigned tasks for the signed-in volunteer (individual, shift, or station-wide). */
export function MyTasksList({ tasks }: { tasks: ApiVolunteerTask[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function toggle(task: ApiVolunteerTask) {
    const nextDone = task.status !== "DONE";
    setError("");
    setActiveId(task.id);
    startTransition(async () => {
      const res = await setMyVolunteerTaskDoneAction(task.id, nextDone);
      setActiveId(null);
      if (!res.success) {
        setError(res.error ?? "Could not update task.");
      } else {
        router.refresh();
      }
    });
  }

  if (tasks.length === 0) {
    return (
      <p className="rounded-btn border border-dashed border-charcoal-300 px-4 py-5 text-center text-sm text-charcoal-500">
        No tasks have been assigned to you or your station yet.
      </p>
    );
  }

  const doneCount = tasks.filter((t) => t.status === "DONE").length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-semibold text-charcoal-600">
        <span>
          {doneCount} of {tasks.length} completed
        </span>
        <span>{Math.round((doneCount / tasks.length) * 100)}%</span>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <ul className="divide-y divide-charcoal-200 rounded-card border border-charcoal-200 bg-white">
        {tasks.map((task) => {
          const isDone = task.status === "DONE";
          return (
            <li
              key={task.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    className={`text-sm font-bold ${isDone ? "text-charcoal-500 line-through" : "text-charcoal-900"}`}
                  >
                    {task.title}
                  </p>
                  <Badge
                    tone={
                      (
                        PRIORITY_TONE as Record<
                          string,
                          "error" | "warning" | "neutral"
                        >
                      )[task.priority] ?? "neutral"
                    }
                  >
                    {task.priority}
                  </Badge>
                  {isDone ? (
                    <Badge tone="success">
                      Done {task.completedByRole === "ADMIN" ? "by admin" : ""}
                    </Badge>
                  ) : null}
                </div>
                {task.description ? (
                  <p className="text-xs text-charcoal-600">
                    {task.description}
                  </p>
                ) : null}
                <p className="text-xs text-charcoal-500">
                  {task.station ? `${task.station.name}` : "Assigned directly"}
                  {task.dueAt
                    ? ` · Due ${new Date(task.dueAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                    : ""}
                </p>
              </div>
              {task.closedByStaff ? (
                <span className="shrink-0 text-xs text-charcoal-500">
                  Closed by the organisers
                </span>
              ) : (
                <Button
                  size="sm"
                  variant={isDone ? "secondary" : "primary"}
                  icon={isDone ? LuRotateCcw : LuCheck}
                  loading={pending && activeId === task.id}
                  onClick={() => toggle(task)}
                  className="shrink-0 whitespace-nowrap"
                >
                  {isDone ? "Undo" : "Mark done"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
