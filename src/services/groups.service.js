import Group from "../models/group.model.js";
import { createGroupAllotmentsService } from './allotment.service.js';
import sequelize from "../config/db.config.js";
import { status_code } from "../utils/constants.js";
import Allotment from "../models/allotment.model.js";
import { resolveDateTime } from '../utils/utils.js';
import Member from "../models/member.model.js";
import GroupAllotment from "../models/group-allotment.model.js";
import Transaction from "../models/transaction.model.js";

export const createGroupService = async (body, adminId) => {
    try {
        const result = await sequelize.transaction(async (transaction) => {

            //validating & resolving transaction date
            const startDate = resolveDateTime(body.startDate);

            //creates Group.
            const group = await Group.create(
                {
                    ...body,
                    startDate: startDate,
                    totalMembers: body.members.length
                },
                { transaction }
            );

            //adding admin to the group.
            body.members.push(adminId);

            //add associated members in the group
            await group.addMembers(body.members, { transaction });

            //create all allotments of the Group.
            await createGroupAllotmentsService(group, body.members.length, transaction);

            //get all members of the group
            const getMembers = await group.getMembers({
                attributes: ['memberId', 'name', 'mobileNumber'],
                joinTableAttributes: [],
                transaction
            });

            //Get Group Allotments
            const groupAllotments = await group.getGroupAllotments({
                attributes: ['allotmentId', 'allotmentIndex'],
                order: [['allotmentIndex', 'ASC']],
                transaction
            });

            return {
                ...group.toJSON(),
                members: getMembers,
                allotments: groupAllotments
            }

        });

        return result;

    } catch (error) {
        console.log("Error in creating Group", error);

        if (
            error.name == 'SequelizeUniqueConstraintError' ||
            error.name == 'SequelizeValidationError' ||
            error.name == 'SequelizeForeignKeyConstraintError'

        ) {
            let err = {};
            Object.keys(error.errors).forEach((key) => {
                err[key] = error.errors[key].message;
            });

            throw { err: err, code: 400 };
        }

        throw error;
    }
};

export const getAllGroupsService = async () => {
    try {
        const groups = await Group.findAll();

        return groups;

    } catch (error) {
        console.log("Error in getting all groups", error);
        throw error;
    }
};

export const getGroupByIdService = async (groupId) => {
    try {
        //1. get group details
        const group = await Group.findByPk(groupId);

        if (!group) {
            throw { error: "Group not found", code: status_code.BAD_REQUEST };
        }

        //2. get group members details (no include here)
        const groupMembers = await group.getMembers({
            attributes: ['memberId', 'name', 'mobileNumber'],
            joinTableAttributes: [],
        });

        //3. get group allotments WITH the member who got each slot
        const groupAllotments = await group.getGroupAllotments({
            attributes: ['allotmentId', 'allotmentIndex'],
            include: [{
                model: Allotment,
                attributes: ['memberId'],
                required: false
            }],
            order: [['allotmentIndex', 'ASC']]
        });

        // Set of memberIds allotted in THIS group
        const allottedMemberIds = new Set(
            groupAllotments
                .filter((a) => a.Allotment)
                .map((a) => a.Allotment.memberId)
        );

        //4. members with their allotment status
        const members = groupMembers.map((member) => ({
            ...member.toJSON(),
            isAlloted: allottedMemberIds.has(member.memberId)
        }));

        //5. allotment slots with status and member
        const allotments = groupAllotments.map((a) => ({
            allotmentId: a.allotmentId,
            allotmentIndex: a.allotmentIndex,
            isAlloted: !!a.Allotment,
            memberId: a.Allotment?.memberId ?? null
        }));

        return {
            ...group.toJSON(),
            members,
            allotments
        };

    } catch (error) {
        console.log("Error in getting Group", error);

        if (
            error.name == 'SequelizeUniqueConstraintError' ||
            error.name == 'SequelizeValidationError'
        ) {
            let err = {};
            Object.keys(error.errors).forEach((key) => {
                err[key] = error.errors[key].message;
            });

            throw { err: err, code: 400 };
        };

        throw error;
    }
};

// export const updateGroupService = async (body, groupId, adminMemberId) => {
//     try {
//         const result = await sequelize.transaction(async (transaction) => {
//             const group = await Group.findByPk(groupId, { transaction });

//             if (!group) {
//                 throw {
//                     err: "Group not found",
//                     code: status_code.BAD_REQUEST
//                 };
//             }

//             // Resolve group start date
//             const startDate = resolveDateTime(body.startDate);

//             // Extract member IDs from payload
//             const payloadMemberIds = body.members ?? [];

//             // Ensure IDs are unique
//             const uniquePayloadMemberIds = [...new Set(payloadMemberIds)];

//             // Admin must always be part of the group
//             const desiredMemberIds = [
//                 ...new Set([...uniquePayloadMemberIds, adminMemberId])
//             ];

//             // Fetch current group members
//             const currentMembers = await group.getMembers({ transaction });

//             const currentMemberIds = currentMembers.map(
//                 member => member.memberId
//             );

//             // Compare existing and desired member IDs
//             const normalizeIds = (ids) => [...ids].sort();

//             const currentIds = normalizeIds(currentMemberIds);
//             const desiredIds = normalizeIds(desiredMemberIds);

//             const membersChanged =
//                 currentIds.length !== desiredIds.length ||
//                 currentIds.some((id, index) => id !== desiredIds[index]);

//             // Update group details
//             const { members, ...groupPayload } = body;

//             await group.update(
//                 {
//                     ...groupPayload,
//                     startDate
//                 },
//                 { transaction }
//             );

//             // Update members only if there is an actual difference
//             if (membersChanged) {
//                 // Validate that all requested members exist
//                 const validMembers = await Member.findAll({
//                     where: {
//                         memberId: desiredMemberIds
//                     },
//                     transaction
//                 });

//                 if (validMembers.length !== desiredMemberIds.length) {
//                     throw {
//                         err: "One or more members do not exist.",
//                         code: status_code.BAD_REQUEST
//                     };
//                 }

//                 await group.setMembers(validMembers, { transaction });
//             }

//             return group.toJSON();
//         });

//         return result;

//     } catch (error) {
//         console.log("Error in updating Group", error);

//         if (
//             error.name === 'SequelizeUniqueConstraintError' ||
//             error.name === 'SequelizeValidationError'
//         ) {
//             const err = {};

//             Object.keys(error.errors).forEach((key) => {
//                 err[key] = error.errors[key].message;
//             });

//             throw { err, code: 400 };
//         }

//         throw error;
//     }
// };


export const updateGroupService = async (body, groupId, adminMemberId) => {
    try {
        const result = await sequelize.transaction(async (transaction) => {

            // 1. Fetch and lock group
            const group = await Group.findByPk(groupId, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!group) {
                throw {
                    err: "Group not found.",
                    code: status_code.BAD_REQUEST
                };
            }

            // 2. Get current group members
            const currentMembers = await group.getMembers({
                attributes: ['memberId'],
                joinTableAttributes: [],
                transaction
            });

            const currentMemberIds = currentMembers.map(
                member => member.memberId
            );

            // 3. Prepare desired member IDs
            const membershipProvided = Object.prototype.hasOwnProperty.call(
                body,
                'members'
            );

            if (membershipProvided && !Array.isArray(body.members)) {
                throw {
                    err: "Members must be an array.",
                    code: status_code.BAD_REQUEST
                };
            }

            const requestedMemberIds = membershipProvided
                ? body.members
                : currentMemberIds;

            // Admin must always belong to the group
            const desiredMemberIds = [
                ...new Set([
                    ...requestedMemberIds,
                    adminMemberId
                ])
            ];

            // 4. Validate all requested members
            const validMembers = await Member.findAll({
                where: {
                    memberId: desiredMemberIds
                },
                transaction
            });

            if (validMembers.length !== desiredMemberIds.length) {
                throw {
                    err: "One or more members do not exist.",
                    code: status_code.BAD_REQUEST
                };
            }

            // 5. Identify added and removed members
            const currentSet = new Set(currentMemberIds);
            const desiredSet = new Set(desiredMemberIds);

            const removedMemberIds = currentMemberIds.filter(
                id => !desiredSet.has(id)
            );

            const normalizeIds = ids => [...ids].sort();

            const membersChanged =
                JSON.stringify(normalizeIds(currentMemberIds)) !==
                JSON.stringify(normalizeIds(desiredMemberIds));

            // 6. Fetch and lock existing allotment slots
            const existingSlots = await GroupAllotment.findAll({
                where: { groupId },
                order: [['allotmentIndex', 'ASC']],
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            // 7. Prevent removing members who already have an allotment
            if (removedMemberIds.length > 0) {

                const assignedRemovedMember = existingSlots.find(
                    slot => removedMemberIds.includes(slot.memberId)
                );

                if (assignedRemovedMember) {
                    throw {
                        err: "Cannot remove a member who already has an allotment. Please reassign their allotment first.",
                        code: status_code.BAD_REQUEST
                    };
                }
            }

            // 8. Synchronize group members
            if (membersChanged) {
                await group.setMembers(validMembers, {
                    transaction
                });
            }

            const newTotalMembers = desiredMemberIds.length;

            // 9. Remove extra allotment slots from the highest index
            const extraSlots = existingSlots.filter(
                slot => slot.allotmentIndex >= newTotalMembers
            );

            if (extraSlots.length > 0) {

                // Never delete a slot containing financial/allotment data
                for (const slot of extraSlots) {

                    const hasAllotment = await Allotment.findByPk(
                        slot.allotmentId,
                        { transaction }
                    );

                    const hasTransactions = await Transaction.count({
                        where: {
                            allotmentId: slot.allotmentId
                        },
                        transaction
                    });

                    if (
                        slot.memberId ||
                        hasAllotment ||
                        hasTransactions > 0
                    ) {
                        throw {
                            err: `Cannot remove allotment slot ${slot.allotmentIndex + 1} because it contains existing allotment data. Reassign or resolve it first.`,
                            code: status_code.BAD_REQUEST
                        };
                    }
                }

                await GroupAllotment.destroy({
                    where: {
                        allotmentId: extraSlots.map(
                            slot => slot.allotmentId
                        )
                    },
                    transaction
                });
            }

            // 10. Create missing allotment slots
            const remainingSlots = existingSlots.filter(
                slot => slot.allotmentIndex < newTotalMembers
            );

            const existingIndexes = new Set(
                remainingSlots.map(slot => slot.allotmentIndex)
            );

            const newSlots = [];

            for (let index = 0; index < newTotalMembers; index++) {

                if (!existingIndexes.has(index)) {
                    newSlots.push({
                        groupId,
                        allotmentIndex: index
                    });
                }
            }

            if (newSlots.length > 0) {
                await GroupAllotment.bulkCreate(newSlots, {
                    transaction,
                    validate: true
                });
            }

            // 11. Recalculate actual completed allotments
            const updatedSlots = await GroupAllotment.findAll({
                where: { groupId },
                attributes: ['memberId'],
                transaction
            });

            const totalAllotments = updatedSlots.filter(
                slot => slot.memberId !== null
            ).length;

            // 12. Update group details and counts
            const {
                members,
                totalMembers,
                totalAllotments: ignoredTotalAllotments,
                ...groupPayload
            } = body;

            const startDate = body.startDate !== undefined
                ? resolveDateTime(body.startDate)
                : group.startDate;

            await group.update(
                {
                    ...groupPayload,
                    startDate,
                    totalMembers: newTotalMembers,
                    totalAllotments
                },
                { transaction }
            );

            return {
                ...group.toJSON(),
                totalMembers: newTotalMembers,
                totalAllotments
            };
        });

        return result;

    } catch (error) {

        console.log("Error in updating Group", error);

        if (
            error.name === 'SequelizeUniqueConstraintError' ||
            error.name === 'SequelizeValidationError' ||
            error.name === 'AggregateError'
        ) {
            const err = {};

            (error.errors || []).forEach((item, index) => {
                err[item.path || index] = item.message;
            });

            throw {
                err,
                code: status_code.BAD_REQUEST
            };
        }

        throw error;
    }
};


export const deleteGroupService = async (groupId) => {
    try {

        const group = await Group.findByPk(groupId);

        if (!group) {
            throw { err: "Group not found", code: status_code.BAD_REQUEST };
        };

        if (group.totalAllotments > 0 && group.totalAllotments != group.totalMembers) {
            throw { err: "Group is currently active", code: status_code.UNPROCESSABLE_ENTITY };
        };

        await group.destroy();

        return group.toJSON();

    } catch (error) {
        console.log("Error in updating Group", error);

        if (
            error.name == 'SequelizeUniqueConstraintError' ||
            error.name == 'SequelizeValidationError'
        ) {
            let err = {};
            Object.keys(error.errors).forEach((key) => {
                err[key] = error.errors[key].message;
            });

            throw { err: err, code: 400 };
        }

        throw error;
    }
};

export const getGroupDetailsForPdfService = async (groupId) => {
    try {
        // 1. Get group details
        const group = await Group.findByPk(groupId);

        if (!group) {
            throw {
                error: "Group not found",
                code: status_code.BAD_REQUEST
            };
        }

        // 2. Get all group members
        const groupMembers = await group.getMembers({
            attributes: [
                'memberId',
                'name',
                'mobileNumber'
            ],
            joinTableAttributes: []
        });

        // 3. Get all group allotment slots with complete
        // allotment details and their guarantors
        const groupAllotments = await group.getGroupAllotments({
            attributes: [
                'allotmentId',
                'allotmentIndex'
            ],
            include: [
                {
                    model: Allotment,
                    required: false,
                    include: [
                        {
                            model: Member,
                            as: 'guarantors',
                            attributes: [
                                'memberId',
                                'name',
                                'mobileNumber'
                            ],
                            through: {
                                attributes: []
                            }
                        }
                    ]
                }
            ],
            order: [
                ['allotmentIndex', 'ASC']
            ]
        });

        // 4. Get member IDs who have received allotments
        const allottedMemberIds = new Set(
            groupAllotments
                .filter((item) => item.Allotment)
                .map((item) => item.Allotment.memberId)
        );

        // 5. Add allotment status to group members
        const members = groupMembers.map((member) => ({
            ...member.toJSON(),
            isAlloted: allottedMemberIds.has(member.memberId)
        }));

        // 6. Prepare allotment slots with complete details
        const allotments = groupAllotments.map((item) => ({
            allotmentId: item.allotmentId,
            allotmentIndex: item.allotmentIndex,
            isAlloted: !!item.Allotment,
            allotment: item.Allotment
                ? item.Allotment.toJSON()
                : null
        }));

        // 7. Return complete group details
        return {
            ...group.toJSON(),
            members,
            allotments
        };

    } catch (error) {
        console.log("Error in getting Group details for PDF", error);

        if (
            error.name === 'SequelizeUniqueConstraintError' ||
            error.name === 'SequelizeValidationError'
        ) {
            let err = {};

            Object.keys(error.errors || {}).forEach((key) => {
                err[key] = error.errors[key].message;
            });

            throw {
                err,
                code: status_code.BAD_REQUEST
            };
        }

        throw error;
    }
};
