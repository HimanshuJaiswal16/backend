import { applyMemberInterestCron } from '../controllers/cron.controller.js';

const cronRoute = (app) => {
    app.get("/api/apply-member-interest", applyMemberInterestCron);
};

export default cronRoute;