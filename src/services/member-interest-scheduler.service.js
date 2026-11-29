
import cron from "node-cron";
import { applyMemberInterestService } from "./member-interest.service.js";

let isRunning = false;

export const startMemberInterestScheduler = () => {

    console.log("Starting member interest scheduler...");

    const task = cron.schedule(
        "* * * * *",
        async () => {

            if (isRunning) {
                console.log("Previous interest job is still running. Skipping.");
                return;
            }

            isRunning = true;

            try {
                console.log(
                    `[${new Date().toISOString()}] Member interest scheduler started`
                );

                const result = await applyMemberInterestService();

                // console.log("Interest scheduler completed:", result);

            } catch (error) {
                console.error("Interest scheduler failed:", error);

            } finally {
                isRunning = false;
            }
        },
        {
            timezone: "Asia/Kolkata"
        }
    );

    return task;
};
