import { prisma } from "@/lib/prisma";
import { getNowInAlgiers } from "@/lib/sessionTime";

export function isDemoClockEnabled() {
  return process.env.DEMO_CLOCK_ENABLED === "true";
}

/**
 * Server-side Algiers clock that checks the persisted DemoClock table
 * when DEMO_CLOCK_ENABLED === "true".
 */
export async function getServerNowInAlgiers() {
  if (isDemoClockEnabled()) {
    try {
      const record = await prisma.demoClock.findFirst({
        orderBy: { id: "asc" },
      });
      if (record?.day && record?.time) {
        globalThis.__PUI_DEMO_CLOCK = { day: record.day, time: record.time };
        return getNowInAlgiers({ day: record.day, time: record.time });
      }
      globalThis.__PUI_DEMO_CLOCK = null;
    } catch {
      // Fallback to in-memory or real Algiers clock
    }
  }

  return getNowInAlgiers();
}
