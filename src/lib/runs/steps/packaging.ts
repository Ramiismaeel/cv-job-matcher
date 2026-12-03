import "server-only";
import { db } from "@/lib/db";
import { buildPackage } from "@/lib/package/build";
import { loadPackageInput } from "@/lib/package/service";
import { t } from "@/i18n";
import type { StepHandler } from "../engine";
import type { StepDeps } from "./context";

/** PACKAGING: render PDFs + CSV, zip, upload to R2 under runs/{runId}/, then DONE. */
export function packagingStep(deps: StepDeps): StepHandler {
  return async (ctx) => {
    const input = await loadPackageInput(ctx.runId, deps.timeZone);
    const built = await buildPackage(input, deps.now());
    const key = `runs/${ctx.runId}/${built.fileName}`;
    await deps.storage.put(key, built.bytes, "application/zip");

    const previous = await db.searchRun.findUnique({
      where: { id: ctx.runId },
      select: { zipFileKey: true },
    });
    await db.searchRun.update({ where: { id: ctx.runId }, data: { zipFileKey: key } });
    if (previous?.zipFileKey && previous.zipFileKey !== key) {
      await deps.storage.remove([previous.zipFileKey]);
    }
    return { next: "DONE", detail: t.package.done };
  };
}
