
import sequelize from "../config/db.config.js";
import Member from "../models/member.model.js";
import MemberInterestTracking from "../models/member-interest-tracking.model.js";
import Transaction from "../models/transaction.model.js";

// Round amounts to 2 decimal places.
const roundAmount = (amount) =>
    Math.round((Number(amount) + Number.EPSILON) * 100) / 100;


// Add one interest interval while preserving the original anniversary date.
const addInterestInterval = (
    date,
    frequency,
    anchorDate = date
) => {
    const nextDate = new Date(date);
    const anchor = new Date(anchorDate);

    if (frequency === "DAILY") {
        nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    }

    else if (frequency === "MONTHLY") {
        const originalDay = anchor.getUTCDate();

        nextDate.setUTCDate(1);
        nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);

        const lastDay = new Date(
            Date.UTC(
                nextDate.getUTCFullYear(),
                nextDate.getUTCMonth() + 1,
                0
            )
        ).getUTCDate();

        nextDate.setUTCDate(Math.min(originalDay, lastDay));
    }

    else if (frequency === "YEARLY") {
        const originalMonth = anchor.getUTCMonth();
        const originalDay = anchor.getUTCDate();

        nextDate.setUTCDate(1);
        nextDate.setUTCFullYear(nextDate.getUTCFullYear() + 1);
        nextDate.setUTCMonth(originalMonth);

        const lastDay = new Date(
            Date.UTC(
                nextDate.getUTCFullYear(),
                originalMonth + 1,
                0
            )
        ).getUTCDate();

        nextDate.setUTCDate(Math.min(originalDay, lastDay));
    }

    return nextDate;
};


// Calculate ledger balance and identify when the balance
// most recently changed from non-negative to negative.
const calculateLedgerBalance = (transactions) => {
    let balance = 0;
    let negativeBalanceSince = null;

    for (const item of transactions) {
        const credit = Number(item.credit || 0);
        const debit = Number(item.debit || 0);

        const previousBalance = balance;

        balance = roundAmount(balance + credit - debit);

        if (previousBalance >= 0 && balance < 0) {
            negativeBalanceSince = new Date(item.transactionDate);
        }

        if (balance >= 0) {
            negativeBalanceSince = null;
        }
    }

    return {
        balance,
        negativeBalanceSince
    };
};


// Calculate interest using the current outstanding balance.
const calculateInterest = (member, balance) => {
    let interest = 0;

    if (member.interestType === "PERCENTAGE") {
        // member.interest getter returns percentage, e.g. 2 for 2%.
        const percentage = Number(member.interest || 0);

        interest = Math.abs(balance) * percentage / 100;
    }

    else if (member.interestType === "FIXED_AMOUNT") {
        interest = Number(member.interestAmount || 0);
    }

    return roundAmount(interest);
};


// Reset an existing interest tracking cycle.
const deactivateInterestTracking = async (
    tracking,
    dbTransaction
) => {
    if (!tracking) return;

    await tracking.update({
        negativeBalanceSince: null,
        lastInterestApplied: null,
        nextInterestDue: null,
        isActive: false
    }, {
        transaction: dbTransaction
    });
};


// Process interest for one member.
const applyMemberInterest = async (memberId) => {

    return await sequelize.transaction(async (dbTransaction) => {

        // Lock member row to prevent concurrent processing.
        const member = await Member.findByPk(memberId, {
            transaction: dbTransaction,
            lock: dbTransaction.LOCK.UPDATE
        });

        if (!member) {
            return null;
        }

        // Find and lock the tracking record.
        let tracking = await MemberInterestTracking.findOne({
            where: {
                memberId: member.memberId
            },
            transaction: dbTransaction,
            lock: dbTransaction.LOCK.UPDATE
        });

        // Validate interest configuration.
        if (
            !member.isInterestRequired ||
            member.interestType === "NONE" ||
            member.interestFrequency === "NONE"
        ) {
            await deactivateInterestTracking(
                tracking,
                dbTransaction
            );

            return {
                memberId,
                status: "INTEREST_NOT_CONFIGURED"
            };
        }

        // Fetch member ledger transactions.
        const transactions = await Transaction.findAll({
            where: {
                memberId: member.memberId
            },
            attributes: [
                "credit",
                "debit",
                "transactionDate",
                "createdAt"
            ],
            order: [
                ["transactionDate", "ASC"],
                ["createdAt", "ASC"]
            ],
            transaction: dbTransaction
        });

        // Calculate current balance.
        const {
            balance,
            negativeBalanceSince
        } = calculateLedgerBalance(transactions);

        const now = new Date();

        // Stop interest when balance is no longer negative.
        if (balance >= 0 || !negativeBalanceSince) {

            await deactivateInterestTracking(
                tracking,
                dbTransaction
            );

            return {
                memberId,
                balance,
                interestApplied: 0,
                status: "NO_NEGATIVE_BALANCE"
            };
        }

        // Determine whether a new interest cycle is required.
        const isNewCycle =
            !tracking ||
            !tracking.isActive ||
            !tracking.negativeBalanceSince ||
            !tracking.nextInterestDue ||
            new Date(tracking.negativeBalanceSince).getTime() !==
            negativeBalanceSince.getTime();

        // Start a new interest cycle.
        if (isNewCycle) {

            const firstInterestDue = addInterestInterval(
                negativeBalanceSince,
                member.interestFrequency,
                negativeBalanceSince
            );

            if (!tracking) {

                tracking = await MemberInterestTracking.create({
                    memberId: member.memberId,
                    negativeBalanceSince,
                    lastInterestApplied: null,
                    nextInterestDue: firstInterestDue,
                    isActive: true
                }, {
                    transaction: dbTransaction
                });

            } else {

                await tracking.update({
                    negativeBalanceSince,
                    lastInterestApplied: null,
                    nextInterestDue: firstInterestDue,
                    isActive: true
                }, {
                    transaction: dbTransaction
                });
            }
        }

        // Read the persisted due date.
        const nextInterestDue = new Date(
            tracking.nextInterestDue
        );

        // Do not charge interest before its due date.
        if (now.getTime() < nextInterestDue.getTime()) {

            return {
                memberId,
                balance,
                nextInterestDue,
                interestApplied: 0,
                status: "NOT_DUE"
            };
        }

        // Calculate interest on the latest outstanding balance.
        const interestAmount = calculateInterest(
            member,
            balance
        );

        if (
            !Number.isFinite(interestAmount) ||
            interestAmount <= 0
        ) {
            return {
                memberId,
                balance,
                interestApplied: 0,
                status: "INVALID_INTEREST_AMOUNT"
            };
        }

        // Create interest debit transaction.
        await Transaction.create({
            memberId: member.memberId,
            credit: 0,
            debit: interestAmount,
            transactionDate: now,
            note: `Interest ${member.interestType} - ${member.interestFrequency}`
        }, {
            transaction: dbTransaction
        });

        // Calculate next due date from the scheduled due date,
        // preserving the original anniversary date.
        const nextDueDate = addInterestInterval(
            nextInterestDue,
            member.interestFrequency,
            tracking.negativeBalanceSince
        );

        // Update tracking in the same database transaction.
        await tracking.update({
            lastInterestApplied: now,
            nextInterestDue: nextDueDate,
            isActive: true
        }, {
            transaction: dbTransaction
        });

        return {
            memberId,
            previousBalance: balance,
            interestApplied: interestAmount,
            lastInterestApplied: now,
            nextInterestDue: nextDueDate,
            status: "INTEREST_APPLIED"
        };
    });
};


// Main interest scheduler service.
export const applyMemberInterestService = async () => {

    const members = await Member.findAll({
        attributes: ["memberId"],
        where: {
            isInterestRequired: true
        }
    });

    const results = [];

    for (const member of members) {

        try {

            const result = await applyMemberInterest(
                member.memberId
            );

            if (result) {
                results.push(result);
            }

        } catch (error) {

            console.error(
                `Interest processing failed for ${member.memberId}:`,
                error
            );

            results.push({
                memberId: member.memberId,
                status: "FAILED",
                error: error.message
            });
        }
    }

    return {
        totalMembers: members.length,
        processed: results.length,
        results
    };
};
