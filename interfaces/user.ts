import { BeatmapMode } from './beatmap/beatmap';
import { Quest } from './quest';
import { Mission } from './mission';
import { MentorshipRecord } from './mentorshipRecord';
import { FeaturedArtist } from './featuredArtist';
import { Document } from 'mongoose';
import { OsuCover } from '../api/helpers/osuApi';

export enum UserGroup {
    User = 'user',
    Admin = 'admin',
}

export interface PointsInfo {
    total: number;
    available: number;
    mapping: number;
    modding: number;
    other: number;
}

export interface User extends Document {
    _id: any;
    id: string;
    osuId: number;
    username: string;
    group: UserGroup;
    flag: string;
    badge: number;
    queuedBadge: number;
    completedQuests: Quest[];
    completedMissions: Mission[];
    completedMissionsAsGuest: Mission[];
    discordId: string; // js doesnt support 18 digit numbers...
    isMentorshipAdmin: boolean;
    isTeamContestAdmin: boolean;
    /** virtual field to populate */
    mentorships: MentorshipRecord[];
    rank: number;
    easyPoints: number;
    normalPoints: number;
    hardPoints: number;
    insanePoints: number;
    expertPoints: number;
    storyboardPoints: number;
    hitsoundPoints: number;
    skinPoints: number;
    questPoints: number;
    missionPoints: number;
    modPoints: number;
    hostPoints: number;
    contestCreatorPoints: number;
    contestParticipantPoints: number;
    contestScreenerPoints: number;
    contestJudgePoints: number;
    legacyPoints: number;
    osuPoints: number;
    taikoPoints: number;
    catchPoints: number;
    maniaPoints: number;
    totalPoints: number;
    spentPoints: number;
    availablePoints: number;
    pointsInfo: Record<string, any>;
    mainMode: Omit<BeatmapMode, BeatmapMode.Hybrid>;
    createdAt: Date;
    /** virtual field to populate (via menteeRecords) */
    mentees: User[];
    /** virtual field to populate ("user" sub-populate required to compute "mentees") */
    menteeRecords: MentorshipRecord[];
    rankedBeatmapsCount: number;
    globalRank: number;
    pp: number;
    ppOsu: number;
    ppTaiko: number;
    ppCatch: number;
    ppMania: number;
    hasMerchAccess: boolean;
    hasSpecificMerchOrder: boolean;
    isQuestTrailblazer: boolean;
    mentorshipBadge: number;
    cover: OsuCover;
    previouslyRolledArtists: FeaturedArtist['_id'][];
    secretsAttempted: number;
    isConfirmedInsider: boolean;
    momentumStarterRole: string;
    momentumTeamRole: string;
}
