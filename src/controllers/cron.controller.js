
import { applyMemberInterestService } from "../services/member-interest.service.js";
import { status_code } from "../utils/constants.js";
import { errorResponseBody, successResponseBody } from "../utils/responseBody.js";

export const applyMemberInterestCron = async (req, res) => {
    try {
        // Authenticate the Vercel cron request.
        if (
            !process.env.CRON_SECRET ||
            req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`
        ) {
            errorResponseBody.err = "Unauthorized cron request.";
            errorResponseBody.message = "Unauthorized cron request.";
            return res.status(status_code.UNAUTHORIZED).json(errorResponseBody);
        }

        const result = await applyMemberInterestService();

        successResponseBody.message = "Member interest scheduler executed.";
        successResponseBody.data = result;
        return res.status(status_code.OK).json(successResponseBody);

    } catch (error) {
        console.error("Member Interest Cron Error:", error);

        errorResponseBody.message = "Failed to execute member interest scheduler.";
        errorResponseBody.err = error.message;
        return res.status(status_code.INTERNAL_SERVER_ERROR).json(errorResponseBody);
    }
};
