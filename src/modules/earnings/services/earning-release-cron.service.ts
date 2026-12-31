import cron from "node-cron";
import { logger } from "../../../common/logger/logger";
import { EarningsService } from "./earnings.service";

const earningsService = new EarningsService();

// Starts an hourly idempotent sweep that releases credits once their configured holding date has passed.
export function startEarningReleaseSchedule() {
  cron.schedule("0 * * * *", async () => {
    try {
      const result = await earningsService.releaseDue();
      if (result.released) logger.info({ released: result.released }, "Released matured referral earnings");
    } catch (error) {
      logger.error({ error }, "Failed to release matured referral earnings");
    }
  });
}
