"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CABIN_CLASSES, SOURCES } from "seats-mcp/core";

import { runWatch } from "@/lib/poll";
import {
  deleteWatch as removeWatch,
  getWatch,
  insertWatch,
  setWatchEnabled,
} from "@/lib/queries";

export interface ActionResult {
  success: boolean;
  error?: string;
}

const AIRPORTS = /^[A-Za-z]{3}(,[A-Za-z]{3})*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function text(data: FormData, name: string): string | null {
  const value = data.get(name);
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? null : trimmed;
}

function integer(data: FormData, name: string): number | null {
  const raw = text(data, name);
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isInteger(value) ? value : null;
}

export async function createWatch(data: FormData): Promise<ActionResult> {
  const origin = text(data, "origin")?.toUpperCase() ?? "";
  const destination = text(data, "destination")?.toUpperCase() ?? "";
  const startDate = text(data, "startDate") ?? "";
  const endDate = text(data, "endDate") ?? startDate;
  const cabin = text(data, "cabin") ?? "economy";

  if (!AIRPORTS.test(origin) || !AIRPORTS.test(destination)) {
    return { success: false, error: "Origin and destination must be 3-letter airport codes." };
  }
  if (!DATE.test(startDate) || !DATE.test(endDate)) {
    return { success: false, error: "Dates must be YYYY-MM-DD." };
  }
  if (endDate < startDate) {
    return { success: false, error: "End date is before the start date." };
  }
  if (!(CABIN_CLASSES as readonly string[]).includes(cabin)) {
    return { success: false, error: "Unknown cabin." };
  }

  for (const field of ["departAfter", "departBefore", "arriveAfter", "arriveBefore"]) {
    const value = text(data, field);
    if (value && !TIME.test(value)) {
      return { success: false, error: `${field} must be a 24-hour time such as 09:00.` };
    }
  }

  const sources = text(data, "sources");
  if (sources) {
    const bad = sources
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && !(SOURCES as readonly string[]).includes(s));
    if (bad.length > 0) {
      return { success: false, error: `Unknown mileage program(s): ${bad.join(", ")}.` };
    }
  }

  const passengers = integer(data, "passengers") ?? 1;
  const pollInterval = integer(data, "pollIntervalMinutes") ?? 360;
  const maxPages = integer(data, "maxPages") ?? 1;

  if (passengers < 1 || passengers > 9) {
    return { success: false, error: "Passengers must be between 1 and 9." };
  }
  if (pollInterval < 30 || pollInterval > 10080) {
    return { success: false, error: "Poll interval must be between 30 minutes and a week." };
  }

  const dropPct = Number(text(data, "alertDropPct") ?? "5");
  if (!Number.isFinite(dropPct) || dropPct < 0 || dropPct > 90) {
    return { success: false, error: "Drop threshold must be a percentage between 0 and 90." };
  }

  let id: number;
  try {
    id = insertWatch({
      name: text(data, "name") ?? `${origin} to ${destination}`,
      origin,
      destination,
      start_date: startDate,
      end_date: endDate,
      cabin,
      passengers,
      max_stops: integer(data, "maxStops"),
      depart_after: text(data, "departAfter"),
      depart_before: text(data, "departBefore"),
      arrive_after: text(data, "arriveAfter"),
      arrive_before: text(data, "arriveBefore"),
      sources,
      carriers: text(data, "carriers"),
      max_pages: maxPages,
      alert_on_new: text(data, "alertOnNew") ? 1 : 0,
      alert_drop_pct: dropPct / 100,
      alert_threshold_miles: integer(data, "alertThresholdMiles"),
      alert_cooldown_minutes: integer(data, "alertCooldownMinutes") ?? 180,
      poll_interval_minutes: pollInterval,
      enabled: 1,
    });
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Could not save the watch.",
    };
  }

  revalidatePath("/");
  redirect(`/watches/${id}`);
}

export async function deleteWatchAction(id: number): Promise<ActionResult> {
  removeWatch(id);
  revalidatePath("/");
  redirect("/");
}

export async function toggleWatchAction(
  id: number,
  enabled: boolean
): Promise<ActionResult> {
  setWatchEnabled(id, enabled);
  revalidatePath("/");
  revalidatePath(`/watches/${id}`);
  return { success: true };
}

/**
 * Runs the same code path as the scheduled poller and debits the same ledger,
 * so there is one accounting of API usage rather than two.
 */
export async function runWatchNowAction(id: number): Promise<ActionResult> {
  const watch = getWatch(id);
  if (!watch) {
    return { success: false, error: "Watch not found." };
  }

  const outcome = await runWatch(watch);
  revalidatePath("/");
  revalidatePath(`/watches/${id}`);

  return outcome.status === "ok"
    ? { success: true }
    : { success: false, error: outcome.error };
}

export interface WatchProposalInput {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  cabin: string;
  passengers: number;
  maxStops?: number;
  departAfter?: string;
  departBefore?: string;
  arriveBefore?: string;
  alertThresholdMiles?: number;
}

/**
 * Commits a watch the chat assistant proposed. The assistant never writes
 * directly — it raises a proposal and the user clicks through to here, so a
 * mis-parsed date or an unintended recurring quota cost is caught first.
 *
 * Validation is re-run here rather than trusted from the model.
 */
export async function createWatchFromProposal(
  proposal: WatchProposalInput
): Promise<ActionResult & { message?: string }> {
  const origin = proposal.origin?.toUpperCase() ?? "";
  const destination = proposal.destination?.toUpperCase() ?? "";
  const endDate = proposal.endDate || proposal.startDate;

  if (!AIRPORTS.test(origin) || !AIRPORTS.test(destination)) {
    return { success: false, error: "Origin and destination must be 3-letter airport codes." };
  }
  if (!DATE.test(proposal.startDate) || !DATE.test(endDate)) {
    return { success: false, error: "Dates must be YYYY-MM-DD." };
  }
  if (endDate < proposal.startDate) {
    return { success: false, error: "End date is before the start date." };
  }
  if (!(CABIN_CLASSES as readonly string[]).includes(proposal.cabin)) {
    return { success: false, error: `Unknown cabin "${proposal.cabin}".` };
  }
  for (const value of [proposal.departAfter, proposal.departBefore, proposal.arriveBefore]) {
    if (value && !TIME.test(value)) {
      return { success: false, error: "Times must be 24-hour HH:MM." };
    }
  }
  const passengers = Number(proposal.passengers) || 1;
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 9) {
    return { success: false, error: "Passengers must be between 1 and 9." };
  }

  let id: number;
  try {
    id = insertWatch({
      name: proposal.name?.slice(0, 60) || `${origin} to ${destination}`,
      origin,
      destination,
      start_date: proposal.startDate,
      end_date: endDate,
      cabin: proposal.cabin,
      passengers,
      max_stops: proposal.maxStops ?? null,
      depart_after: proposal.departAfter ?? null,
      depart_before: proposal.departBefore ?? null,
      arrive_after: null,
      arrive_before: proposal.arriveBefore ?? null,
      sources: null,
      carriers: null,
      max_pages: 1,
      alert_on_new: 1,
      alert_drop_pct: 0.05,
      alert_threshold_miles: proposal.alertThresholdMiles ?? null,
      alert_cooldown_minutes: 180,
      poll_interval_minutes: 360,
      enabled: 1,
    });
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Could not save the watch.",
    };
  }

  revalidatePath("/");
  return {
    success: true,
    message: `Watch #${id} checks every 6 hours — 4 API calls a day.`,
  };
}
