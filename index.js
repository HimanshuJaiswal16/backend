import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import sequelize from './src/config/db.config.js';
import './src/models/index.js';

import membersRoute from './src/routes/members.route.js';
import groupsRoute from './src/routes/groups.route.js';
import allotmentRoute from './src/routes/allotments.route.js';
import descriptionRoute from './src/routes/descriptions.route.js';
import transactionRoute from './src/routes/transactions.route.js';
import authRoute from './src/routes/auth.route.js';
import cronRoute from './src/routes/cron.route.js';

import { startMemberInterestScheduler } from './src/services/member-interest-scheduler.service.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

//routes
membersRoute(app);
groupsRoute(app);
allotmentRoute(app);
descriptionRoute(app);
transactionRoute(app);
authRoute(app);
cronRoute(app);

app.get('/', (req, res) => {

    return res.status(200).json({ status: 'Running' })
});

app.listen(process.env.PORT, async () => {
    console.log(`server is running ${process.env.PORT}`);

    try {
        await sequelize.authenticate();
        console.log('Connection has been established successfully.');
        // Start local cron only when explicitly enabled.
        if (
            process.env.ENABLE_LOCAL_CRON === "true"
        ) {
            startMemberInterestScheduler();
        };

        await sequelize.sync({ alter: true });
        console.log('Database synchronized successfully.');

    } catch (error) {
        console.error('Unable to connect to the database:', error);
    }
});
