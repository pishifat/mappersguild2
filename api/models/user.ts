import mongoose, { Model, Schema } from 'mongoose';
import { User, PointsInfo } from '../../interfaces/user';
import { escapeUsername } from '../helpers/helpers';

const UserSchema = new Schema({
    osuId: { type: Number, required: true, unique: true },
    username: { type: String, required: true },
    group: { type: String, enum: ['user', 'admin'], default: 'user' },
    flag: { type: String },
    badge: { type: Number, default: 0 },
    queuedBadge: { type: Number, default: 0 },
    discordId: { type: String },
    isMentorshipAdmin: { type: Boolean },
    isTeamContestAdmin: { type: Boolean },
    rank: { type: Number, default: 0 },
    easyPoints: { type: Number, default: 0 },
    normalPoints: { type: Number, default: 0 },
    hardPoints: { type: Number, default: 0 },
    insanePoints: { type: Number, default: 0 },
    expertPoints: { type: Number, default: 0 },
    storyboardPoints: { type: Number, default: 0 },
    hitsoundPoints: { type: Number, default: 0 },
    skinPoints: { type: Number, default: 0 },
    questPoints: { type: Number, default: 0 },
    missionPoints: { type: Number, default: 0 },
    modPoints: { type: Number, default: 0 },
    hostPoints: { type: Number, default: 0 },
    contestCreatorPoints: { type: Number, default: 0 },
    contestParticipantPoints: { type: Number, default: 0 },
    contestScreenerPoints: { type: Number, default: 0 },
    contestJudgePoints: { type: Number, default: 0 },
    legacyPoints: { type: Number, default: 0 },
    osuPoints: { type: Number, default: 0 },
    taikoPoints: { type: Number, default: 0 },
    catchPoints: { type: Number, default: 0 },
    maniaPoints: { type: Number, default: 0 },
    spentPoints: { type: Number, default: 0 },
    completedQuests: [{ type: 'ObjectId', ref: 'Quest' }],
    completedMissions: [{ type: 'ObjectId', ref: 'Mission' }],
    completedMissionsAsGuest: [{ type: 'ObjectId', ref: 'Mission' }],
    rankedBeatmapsCount: { type: Number },
    globalRank: { type: Number },
    pp: { type: Number },
    ppOsu: { type: Number },
    ppTaiko: { type: Number },
    ppCatch: { type: Number },
    ppMania: { type: Number },
    hasMerchAccess: { type: Boolean },
    hasSpecificMerchOrder: { type: Boolean },
    isQuestTrailblazer: { type: Boolean },
    mentorshipBadge: { type: Number },
    cover: { type: Object },
    previouslyRolledArtists: [{ type: 'ObjectId', ref: 'FeaturedArtist', default: [] }],
    /* Momentum priority quest */
    secretsAttempted: { type: Number, default: 0 },
    isConfirmedInsider: { type: Boolean, default: false },
    momentumStarterRole: { type: String },
    momentumTeamRole: { type: String }, // leaves out the "TEAM " part of the role
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

// if this changes, also change it in users route
UserSchema.virtual('totalPoints').get(function(this: User) {
    return Math.round((this.easyPoints + this.normalPoints + this.hardPoints + this.insanePoints + this.expertPoints +
        this.storyboardPoints + this.hitsoundPoints + this.skinPoints + this.questPoints + this.modPoints + this.hostPoints +
        this.contestCreatorPoints + this.contestParticipantPoints + this.contestScreenerPoints + this.contestJudgePoints +
        this.missionPoints + this.legacyPoints)*10)/10;
});

UserSchema.virtual('availablePoints').get(function(this: User) {
    return Math.round((this.totalPoints - this.spentPoints)*10)/10;
});

UserSchema.virtual('pointsInfo').get(function(this: User) {
    const pointsInfo: PointsInfo = {
        total: this.totalPoints,
        available: this.availablePoints,
        mapping: Math.round((this.osuPoints + this.taikoPoints + this.catchPoints + this.maniaPoints)*10)/10,
        modding: this.modPoints,
        other: this.storyboardPoints + this.hitsoundPoints + this.skinPoints + this.questPoints + this.hostPoints +
        this.contestCreatorPoints + this.contestParticipantPoints + this.contestScreenerPoints + this.contestJudgePoints + this.legacyPoints,
    };

    return pointsInfo;
});

UserSchema.virtual('mainMode').get(function(this: User) {
    const modes = [
        {
            name: 'osu',
            points: this.osuPoints,
        },
        {
            name: 'catch',
            points: this.catchPoints,
        },
        {
            name: 'taiko',
            points: this.taikoPoints,
        },
        {
            name: 'mania',
            points: this.maniaPoints,
        },
    ];

    modes.sort((a, b) => b.points - a.points);

    return modes[0].name;
});

UserSchema.virtual('mentorships', {
    ref: 'MentorshipRecord',
    localField: '_id',
    foreignField: 'user',
});

// where user is mentor
UserSchema.virtual('menteeRecords', {
    ref: 'MentorshipRecord',
    localField: '_id',
    foreignField: 'mentor',
});

// distinct mentees
UserSchema.virtual('mentees').get(function(this: any) {
    if (!this.menteeRecords) return [];

    const seen = new Set<string>();
    const result: any[] = [];

    for (const record of this.menteeRecords) {
        const menteeUser = record.user;

        if (menteeUser && !seen.has(menteeUser.id)) {
            seen.add(menteeUser.id);
            result.push(menteeUser);
        }
    }

    return result;
});

interface QueryHelpers {
    byUsername(this: any, username: string): any;
    byUsernameOrOsuId(this: any, user: string): any;
}

(UserSchema.query as any).byUsername = function (this: any, username: string) {
    return this.where({ username: new RegExp('^' + escapeUsername(username) + '$', 'i') });
};

(UserSchema.query as any).byUsernameOrOsuId = function (this: any, user: string) {
    const osuId = parseInt(user, 10);

    if (isNaN(osuId)) {
        this.byUsername(user);

        return this.where({ username: new RegExp('^' + escapeUsername(user) + '$', 'i') });
    } else {
        return this.where({ osuId });
    }
};

const UserModel = mongoose.model<User, Model<User, QueryHelpers>>('User', UserSchema);

const populatePointsVirtuals = 'osuId username rank easyPoints normalPoints hardPoints insanePoints expertPoints storyboardPoints skinPoints questPoints modPoints hostPoints contestCreatorPoints contestParticipantPoints contestScreenerPoints contestJudgePoints';

export { UserModel, populatePointsVirtuals };
