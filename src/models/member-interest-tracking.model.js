
import { DataTypes } from "sequelize";
import sequelize from "../config/db.config.js";

const MemberInterestTracking = sequelize.define(
    "MemberInterestTracking",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false
        },

        memberId: {
            type: DataTypes.UUID,
            allowNull: false,
            unique: true,

            references: {
                model: "members",
                key: "memberId"
            },

            onDelete: "CASCADE",
            onUpdate: "CASCADE"
        },

        negativeBalanceSince: {
            type: DataTypes.DATE,
            allowNull: true
        },

        lastInterestApplied: {
            type: DataTypes.DATE,
            allowNull: true
        },

        nextInterestDue: {
            type: DataTypes.DATE,
            allowNull: true
        },

        // Whether the member currently has an active
        // negative-balance interest cycle.
        isActive: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        }
    },
    {
        tableName: "member_interest_tracking",
        timestamps: true,
        paranoid: false,
        indexes: [
            {
                fields: ["isActive", "nextInterestDue"]
            }
        ]
    }
);

export default MemberInterestTracking;
