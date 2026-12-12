"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const middlewares_1 = require("../../helpers/middlewares");
const mission_1 = require("../../models/mission");
const beatmap_1 = require("../../models/beatmap/beatmap");
const user_1 = require("../../models/user");
const mission_2 = require("../../../interfaces/mission");
const featuredArtist_1 = require("../../models/featuredArtist");
const osuBot_1 = require("../../helpers/osuBot");
const points_1 = require("../../helpers/points");
const adminMissionsRouter = express_1.default.Router();
adminMissionsRouter.use(middlewares_1.isLoggedIn);
adminMissionsRouter.use(middlewares_1.isAdmin);
adminMissionsRouter.use(middlewares_1.isSuperAdmin);
/* GET quests */
adminMissionsRouter.get('/load', async (req, res) => {
    const m = await mission_1.MissionModel
        .find({})
        .extendedDefaultPopulate()
        .sort({ createdAt: -1, status: -1, name: 1 });
    res.json(m);
});
/* GET classified quests */
adminMissionsRouter.get('/loadClassifiedQuests', async (req, res) => {
    const missions = await mission_1.MissionModel
        .find({ isShowcaseMission: true })
        .select('name isArtistShowcase isGenreShowcase')
        .sort({ createdAt: -1 });
    res.json(missions);
});
/* GET artist labels offered in a specific classified quest */
adminMissionsRouter.get('/:id/loadClassifiedQuestArtists', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.id)
        .populate({ path: 'showcaseMissionArtists', populate: { path: 'artist', select: 'label osuId' } })
        .populate({ path: 'showcaseMissionSongs', populate: { path: 'song', select: '_id' } })
        .populate({ path: 'showcaseMissionSongsByGenre', populate: { path: 'songs', select: '_id' } })
        .orFail();
    // collect FeaturedArtist IDs that appear in any newer classified quest
    const newerMissions = await mission_1.MissionModel
        .find({ name: /Classified/, createdAt: { $gt: mission.createdAt } })
        .populate({ path: 'showcaseMissionArtists', populate: { path: 'artist', select: '_id' } })
        .populate({ path: 'showcaseMissionSongs', populate: { path: 'song', select: '_id' } })
        .populate({ path: 'showcaseMissionSongsByGenre', populate: { path: 'songs', select: '_id' } });
    const newerArtistIds = new Set();
    for (const newer of newerMissions) {
        for (const entry of newer.showcaseMissionArtists) {
            if (entry.artist?._id)
                newerArtistIds.add(entry.artist._id.toString());
        }
        const newerSongIds = newer.showcaseMissionSongs.map(e => e.song?._id).filter(Boolean);
        for (const entry of newer.showcaseMissionSongsByGenre) {
            for (const song of entry.songs || []) {
                if (song?._id)
                    newerSongIds.push(song._id);
            }
        }
        if (newerSongIds.length) {
            const newerFeaturedArtists = await featuredArtist_1.FeaturedArtistModel.find({ songs: { $in: newerSongIds } }).select('_id');
            for (const a of newerFeaturedArtists) {
                newerArtistIds.add(a._id.toString());
            }
        }
    }
    let artists = [];
    if (mission.isArtistShowcase && mission.showcaseMissionArtists?.length) {
        const seen = new Set();
        for (const entry of mission.showcaseMissionArtists) {
            const label = entry.artist?.label;
            if (label && !seen.has(label)) {
                seen.add(label);
                artists.push({
                    label,
                    osuId: entry.artist?.osuId,
                    isLatest: !newerArtistIds.has(entry.artist._id.toString()),
                });
            }
        }
    }
    else if (mission.isGenreShowcase && mission.showcaseMissionSongsByGenre?.length) {
        const songIds = [];
        for (const entry of mission.showcaseMissionSongsByGenre) {
            for (const song of entry.songs || []) {
                if (song?._id)
                    songIds.push(song._id);
            }
        }
        const featuredArtists = await featuredArtist_1.FeaturedArtistModel.find({ songs: { $in: songIds } }).select('label osuId');
        artists = featuredArtists.map(a => ({
            label: a.label,
            osuId: a.osuId,
            isLatest: !newerArtistIds.has(a._id.toString()),
        }));
    }
    else if (mission.showcaseMissionSongs?.length) {
        const songIds = mission.showcaseMissionSongs.map((entry) => entry.song?._id).filter(Boolean);
        const featuredArtists = await featuredArtist_1.FeaturedArtistModel.find({ songs: { $in: songIds } }).select('label osuId');
        artists = featuredArtists.map(a => ({
            label: a.label,
            osuId: a.osuId,
            isLatest: !newerArtistIds.has(a._id.toString()),
        }));
    }
    artists.sort((a, b) => {
        const aHasId = a.osuId > 0 ? 1 : 0;
        const bHasId = b.osuId > 0 ? 1 : 0;
        if (aHasId !== bHasId)
            return aHasId - bHasId;
        return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
    });
    res.json(artists);
});
/* GET genres and songs eligible for Classified quest */
adminMissionsRouter.get('/loadClassifiedGenres', async (req, res) => {
    const artists = await featuredArtist_1.FeaturedArtistModel
        .find({
        $or: [
            { osuId: 0 },
            { osuId: { $exists: false } },
        ],
        songsTimed: true,
        hasRankedMaps: { $ne: true },
        songs: { $exists: true, $ne: [] },
    })
        .defaultPopulateWithSongs();
    const genreMap = new Map();
    const untaggedSongs = [];
    for (const artist of artists) {
        for (const song of artist.songs) {
            if (song.isExcludedFromClassified || !song.oszUrl)
                continue;
            if (!song.tags || !song.tags.length) {
                untaggedSongs.push({ artist: song.artist, title: song.title, id: song.id });
            }
            else {
                for (const tag of song.tags) {
                    if (!genreMap.has(tag)) {
                        genreMap.set(tag, []);
                    }
                    genreMap.get(tag).push({ artist: song.artist, title: song.title, id: song.id });
                }
            }
        }
    }
    const genres = [...genreMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, songs]) => ({ name, songs }));
    res.json({ genres, untaggedSongs });
});
/* GET quests */
adminMissionsRouter.get('/loadClassifiedArtists', async (req, res) => {
    const artists = await featuredArtist_1.FeaturedArtistModel
        .find({
        $or: [
            { osuId: 0 },
            { osuId: { $exists: false } },
        ],
        songsTimed: true,
        hasRankedMaps: { $ne: true },
        songs: { $exists: true, $ne: [] },
    })
        .collation({ locale: 'en' }) // ignores case sensitivity
        .sort({ label: 1 })
        .defaultPopulateWithSongs();
    res.json(artists);
});
/* POST add quest */
adminMissionsRouter.post('/create', async (req, res) => {
    const { deadline, name, tier, artists, objective, winCondition, isShowcaseMission, isArtistShowcase, isGenreShowcase, userMaximumRankedBeatmapsCount, userMaximumGlobalRank, userMaximumPp, userMinimumPp, userMinimumRank, beatmapEarliestSubmissionDate, beatmapLatestSubmissionDate, beatmapMinimumFavorites, beatmapDifficulties, beatmapMinimumPlayCount, beatmapMinimumLength, beatmapMaximumLength, isUniqueToRanked, isUniqueArtistToRanked, isOsuOriginal, modes, additionalRequirement } = req.body;
    const validModes = [];
    for (const mode of modes) {
        switch (mode) {
            case 'osu':
                validModes.push(mission_2.MissionMode.Osu);
                break;
            case 'taiko':
                validModes.push(mission_2.MissionMode.Taiko);
                break;
            case 'catch':
                validModes.push(mission_2.MissionMode.Catch);
                break;
            case 'mania':
                validModes.push(mission_2.MissionMode.Mania);
                break;
            default:
                break;
        }
    }
    if (!validModes.length) {
        validModes.push(mission_2.MissionMode.Osu, mission_2.MissionMode.Taiko, mission_2.MissionMode.Catch, mission_2.MissionMode.Mania);
    }
    const mission = new mission_1.MissionModel;
    mission.deadline = deadline;
    mission.tier = tier;
    mission.name = name;
    mission.artists = artists.map(a => a._id);
    mission.objective = objective;
    mission.status = mission_2.MissionStatus.Hidden;
    mission.winCondition = winCondition;
    mission.modes = validModes;
    mission.isShowcaseMission = isShowcaseMission;
    mission.isArtistShowcase = isArtistShowcase;
    mission.isGenreShowcase = isGenreShowcase;
    mission.isSeparate = false;
    mission.openingAnnounced = false;
    mission.closingAnnounced = false;
    mission.userMaximumRankedBeatmapsCount = userMaximumRankedBeatmapsCount;
    mission.userMaximumGlobalRank = userMaximumGlobalRank;
    mission.userMaximumPp = userMaximumPp;
    mission.userMinimumPp = userMinimumPp;
    mission.userMinimumRank = userMinimumRank;
    mission.beatmapEarliestSubmissionDate = new Date(beatmapEarliestSubmissionDate);
    mission.beatmapLatestSubmissionDate = new Date(beatmapLatestSubmissionDate);
    mission.beatmapMinimumFavorites = beatmapMinimumFavorites;
    mission.beatmapMinimumPlayCount = beatmapMinimumPlayCount;
    mission.beatmapDifficulties = beatmapDifficulties;
    mission.beatmapMinimumLength = beatmapMinimumLength;
    mission.beatmapMaximumLength = beatmapMaximumLength;
    mission.isUniqueToRanked = isUniqueToRanked;
    mission.isUniqueArtistToRanked = isUniqueArtistToRanked;
    mission.isOsuOriginal = isOsuOriginal;
    mission.additionalRequirement = additionalRequirement;
    await mission.save();
    res.json(mission);
});
/* POST rename mission */
adminMissionsRouter.post('/:id/rename', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { name: req.body.name }).orFail();
    res.json(req.body.name);
});
/* POST update mission tier */
adminMissionsRouter.post('/:id/updateTier', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { tier: req.body.tier }).orFail();
    res.json(req.body.tier);
});
/* POST update mission objective */
adminMissionsRouter.post('/:id/updateObjective', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { objective: req.body.objective }).orFail();
    res.json(req.body.objective);
});
/* POST update mission win condition */
adminMissionsRouter.post('/:id/updateWinCondition', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { winCondition: req.body.winCondition }).orFail();
    res.json(req.body.winCondition);
});
/* POST update mission status */
adminMissionsRouter.post('/:id/updateStatus', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { status: req.body.status }).orFail();
    res.json(req.body.status);
});
/* POST toggle mode */
adminMissionsRouter.post('/:id/toggleMode', async (req, res) => {
    const mission = await mission_1.MissionModel.findById(req.params.id).orFail();
    if (mission.modes && mission.modes.includes(req.body.mode)) {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $pull: { modes: req.body.mode } });
    }
    else {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $push: { modes: req.body.mode } });
    }
    const updatedMission = await mission_1.MissionModel.findById(req.params.id).extendedDefaultPopulate().orFail();
    res.json(updatedMission.modes);
});
/* POST toggle artist */
adminMissionsRouter.post('/:id/toggleArtist', async (req, res) => {
    const mission = await mission_1.MissionModel.findById(req.params.id).extendedDefaultPopulate().orFail();
    const artist = await featuredArtist_1.FeaturedArtistModel.findOne({ label: req.body.artistLabel }).orFail();
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $pull: { artists: null } });
    let artistIds = [];
    if (mission.artists && mission.artists.length) {
        artistIds = mission.artists.map(a => a.id);
    }
    if (artistIds.includes(artist.id)) {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $pull: { artists: artist.id } });
    }
    else {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $push: { artists: artist.id } });
    }
    const updatedMission = await mission_1.MissionModel.findById(req.params.id).extendedDefaultPopulate().orFail();
    res.json(updatedMission.artists);
});
/* POST update mission deadline */
adminMissionsRouter.post('/:id/updateDeadline', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { deadline: new Date(req.body.deadline) }).extendedDefaultPopulate().orFail();
    res.json(req.body.deadline);
});
/* POST toggle isShowcaseMission */
adminMissionsRouter.post('/:id/toggleIsShowcaseMission', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isShowcaseMission: req.body.isShowcaseMission }).orFail();
    res.json(req.body.isShowcaseMission);
});
/* POST toggle isArtistShowcase */
adminMissionsRouter.post('/:id/toggleIsArtistShowcase', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isArtistShowcase: req.body.isArtistShowcase }).orFail();
    res.json(req.body.isArtistShowcase);
});
/* POST toggle isGenreShowcase */
adminMissionsRouter.post('/:id/toggleIsGenreShowcase', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isGenreShowcase: req.body.isGenreShowcase }).orFail();
    res.json(req.body.isGenreShowcase);
});
/* POST add genre option */
adminMissionsRouter.post('/:id/addGenreOption', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $addToSet: { genreOptions: req.body.genreOption } }).orFail();
    const mission = await mission_1.MissionModel.findById(req.params.id).orFail();
    res.json(mission.genreOptions);
});
/* POST remove genre option */
adminMissionsRouter.post('/:id/removeGenreOption', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $pull: { genreOptions: req.body.genreOption } }).orFail();
    const mission = await mission_1.MissionModel.findById(req.params.id).orFail();
    res.json(mission.genreOptions);
});
/* POST toggle isSeparate */
adminMissionsRouter.post('/:id/toggleIsSeparate', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isSeparate: req.body.isSeparate }).orFail();
    res.json(req.body.isSeparate);
});
/* POST update mission tier */
adminMissionsRouter.post('/:id/updateRemainingArtists', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { remainingArtists: req.body.remainingArtists }).orFail();
    res.json(req.body.remainingArtists);
});
/* POST toggle openingAnnounced */
adminMissionsRouter.post('/:id/toggleOpeningAnnounced', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { openingAnnounced: req.body.openingAnnounced }).orFail();
    res.json(req.body.openingAnnounced);
});
/* POST toggle closingAnnounced */
adminMissionsRouter.post('/:id/toggleClosingAnnounced', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { closingAnnounced: req.body.closingAnnounced }).orFail();
    res.json(req.body.closingAnnounced);
});
/* POST update mission requirement for maximum ranked maps count */
adminMissionsRouter.post('/:id/updateUserMaximumRankedBeatmapsCount', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { userMaximumRankedBeatmapsCount: req.body.userMaximumRankedBeatmapsCount }).orFail();
    res.json(req.body.userMaximumRankedBeatmapsCount);
});
/* POST update mission requirement for maximum global rank */
adminMissionsRouter.post('/:id/updateUserMaximumGlobalRank', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { userMaximumGlobalRank: req.body.userMaximumGlobalRank }).orFail();
    res.json(req.body.userMaximumGlobalRank);
});
/* POST update mission requirement for maximum pp */
adminMissionsRouter.post('/:id/updateUserMaximumPp', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { userMaximumPp: req.body.userMaximumPp }).orFail();
    res.json(req.body.userMaximumPp);
});
/* POST update mission requirement for minimum pp */
adminMissionsRouter.post('/:id/updateUserMinimumPp', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { userMinimumPp: req.body.userMinimumPp }).orFail();
    res.json(req.body.userMinimumPp);
});
/* POST update mission requirement for minimum mg rank */
adminMissionsRouter.post('/:id/updateUserMinimumRank', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { userMinimumRank: req.body.userMinimumRank }).orFail();
    res.json(req.body.userMinimumRank);
});
/* POST update mission requirement for earliest beatmap submission date */
adminMissionsRouter.post('/:id/updateBeatmapEarliestSubmissionDate', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { beatmapEarliestSubmissionDate: new Date(req.body.beatmapEarliestSubmissionDate) }).orFail();
    res.json(req.body.beatmapEarliestSubmissionDate);
});
/* POST update mission requirement for latest beatmap submission date */
adminMissionsRouter.post('/:id/updateBeatmapLatestSubmissionDate', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { beatmapLatestSubmissionDate: new Date(req.body.beatmapLatestSubmissionDate) }).orFail();
    res.json(req.body.beatmapLatestSubmissionDate);
});
/* POST update mission requirement for beatmap minimum favorites */
adminMissionsRouter.post('/:id/updateBeatmapMinimumFavorites', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { beatmapMinimumFavorites: req.body.beatmapMinimumFavorites }).orFail();
    res.json(req.body.beatmapMinimumFavorites);
});
/* POST update mission requirement for beatmap minimum playcount */
adminMissionsRouter.post('/:id/updateBeatmapMinimumPlayCount', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { beatmapMinimumPlayCount: req.body.beatmapMinimumPlayCount }).orFail();
    res.json(req.body.beatmapMinimumPlayCount);
});
/* POST toggle difficulty */
adminMissionsRouter.post('/:id/toggleDifficulty', async (req, res) => {
    const mission = await mission_1.MissionModel.findById(req.params.id).extendedDefaultPopulate().orFail();
    const difficulty = req.body.difficulty;
    if (mission.beatmapDifficulties.includes(difficulty)) {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $pull: { beatmapDifficulties: difficulty } });
    }
    else {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { $push: { beatmapDifficulties: difficulty } });
    }
    const updatedMission = await mission_1.MissionModel.findById(req.params.id).extendedDefaultPopulate().orFail();
    res.json(updatedMission.beatmapDifficulties);
});
/* POST update mission requirement for beatmap minimum length */
adminMissionsRouter.post('/:id/updateBeatmapMinimumLength', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { beatmapMinimumLength: req.body.beatmapMinimumLength }).orFail();
    res.json(req.body.beatmapMinimumLength);
});
/* POST update mission requirement for beatmap maximum length */
adminMissionsRouter.post('/:id/updateBeatmapMaximumLength', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { beatmapMaximumLength: req.body.beatmapMaximumLength }).orFail();
    res.json(req.body.beatmapMaximumLength);
});
/* POST update mission requirement for is unique to ranked */
adminMissionsRouter.post('/:id/toggleIsUniqueToRanked', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isUniqueToRanked: req.body.isUniqueToRanked }).orFail();
    res.json(req.body.isUniqueToRanked);
});
/* POST update mission requirement for is unique artist to ranked */
adminMissionsRouter.post('/:id/toggleIsUniqueArtistToRanked', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isUniqueArtistToRanked: req.body.isUniqueArtistToRanked }).orFail();
    res.json(req.body.isUniqueArtistToRanked);
});
/* POST update mission requirement for is osu original */
adminMissionsRouter.post('/:id/toggleIsOsuOriginal', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { isOsuOriginal: req.body.isOsuOriginal }).orFail();
    res.json(req.body.isOsuOriginal);
});
/* POST update mission additional requirement */
adminMissionsRouter.post('/:id/updateAdditionalRequirement', async (req, res) => {
    await mission_1.MissionModel.findByIdAndUpdate(req.params.id, { additionalRequirement: req.body.additionalRequirement }).orFail();
    res.json(req.body.additionalRequirement);
});
/* POST toggle winning beatmap for mission */
adminMissionsRouter.post('/:missionId/:beatmapId/toggleWinningBeatmap', async (req, res) => {
    const mission = await mission_1.MissionModel.findById(req.params.missionId).extendedDefaultPopulate().orFail();
    const winningBeatmapIds = mission.winningBeatmaps.map(b => b.id);
    const alreadyWinner = winningBeatmapIds.includes(req.params.beatmapId);
    if (alreadyWinner) {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.missionId, { $pull: { winningBeatmaps: req.params.beatmapId } });
    }
    else {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.missionId, { $push: { winningBeatmaps: req.params.beatmapId } });
    }
    const updatedMission = await mission_1.MissionModel.findById(req.params.missionId).extendedDefaultPopulate().orFail();
    res.json(updatedMission.winningBeatmaps);
});
/* POST toggle invalid beatmap for mission */
adminMissionsRouter.post('/:missionId/:beatmapId/toggleInvalidBeatmap', async (req, res) => {
    const mission = await mission_1.MissionModel.findById(req.params.missionId).extendedDefaultPopulate().orFail();
    const invalidBeatmapIds = mission.invalidBeatmaps.map(b => b.id);
    const alreadyInvalid = invalidBeatmapIds.includes(req.params.beatmapId);
    if (alreadyInvalid) {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.missionId, { $pull: { invalidBeatmaps: req.params.beatmapId } });
    }
    else {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.missionId, { $push: { invalidBeatmaps: req.params.beatmapId } });
    }
    const updatedMission = await mission_1.MissionModel.findById(req.params.missionId).extendedDefaultPopulate().orFail();
    res.json(updatedMission.invalidBeatmaps);
});
/* POST toggle isMomentumTeamBeatmap for a winning beatmap */
adminMissionsRouter.post('/:missionId/:beatmapId/toggleIsMomentumTeamBeatmap', async (req, res) => {
    let beatmap = await beatmap_1.BeatmapModel.findById(req.params.beatmapId).defaultPopulate().orFail();
    if (beatmap.host.momentumTeamRole) {
        beatmap = await beatmap_1.BeatmapModel.findByIdAndUpdate(req.params.beatmapId, { isMomentumTeamBeatmap: !req.body.isMomentumTeamBeatmap }).orFail();
    }
    else {
        return res.json({ error: 'User has no TEAM ROLE' });
    }
    res.json(beatmap.isMomentumTeamBeatmap);
});
/* POST toggle isQuestTrailblazer for a user */
adminMissionsRouter.post('/toggleIsQuestTrailblazer', async (req, res) => {
    const userOsuId = req.body.userOsuId;
    const user = await user_1.UserModel.findOne({ osuId: userOsuId }).orFail();
    await user_1.UserModel.findByIdAndUpdate(user._id, { isQuestTrailblazer: true });
    res.json(true);
});
/* POST send keychain announcement for quest */
adminMissionsRouter.post('/:id/sendAnnouncement', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.id)
        .defaultPopulate()
        .orFail();
    const channel = {
        name: `Mappers' Guild keychains`,
        description: `info about mappers' guild keychains`,
    };
    const mapperIds = mission.winningBeatmaps.map(b => b.host.osuId);
    const userIds = mapperIds.concat([3178418]);
    const announcement = await (0, osuBot_1.sendAnnouncement)(userIds, channel, req.body.text);
    if (announcement !== true) {
        return res.json({ error: announcement.error ? announcement.error : `Messages were not sent.` });
    }
    res.json(announcement);
});
/* GET genres and tagged songs for a classified genre showcase quest */
adminMissionsRouter.get('/:id/loadClassifiedQuestGenres', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.id)
        .populate({
        path: 'showcaseMissionSongsByGenre',
        populate: {
            path: 'songs',
            select: 'artist title tags',
        },
    })
        .orFail();
    const allSongMap = new Map();
    for (const entry of mission.showcaseMissionSongsByGenre) {
        for (const song of entry.songs || []) {
            if (!allSongMap.has(song.id)) {
                allSongMap.set(song.id, { artist: song.artist, title: song.title, id: song.id, tags: song.tags || [] });
            }
        }
    }
    const allSongs = [...allSongMap.values()];
    const genreMap = new Map();
    const untaggedSongs = [];
    for (const song of allSongs) {
        if (!song.tags || !song.tags.length) {
            untaggedSongs.push({ artist: song.artist, title: song.title, id: song.id });
        }
        else {
            for (const tag of song.tags) {
                if (!genreMap.has(tag)) {
                    genreMap.set(tag, []);
                }
                genreMap.get(tag).push({ artist: song.artist, title: song.title, id: song.id });
            }
        }
    }
    const genres = [...genreMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, songs]) => ({ name, songs }));
    res.json({ genres, untaggedSongs });
});
/* POST calculate points for all users involved in a mission */
adminMissionsRouter.post('/:id/calculateUserPoints', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.id)
        .populate({
        path: 'winningBeatmaps',
        populate: {
            path: 'host tasks',
            populate: {
                path: 'mappers',
            },
        },
    })
        .orFail();
    const userIds = new Set();
    for (const beatmap of mission.winningBeatmaps) {
        if (beatmap.host?._id) {
            userIds.add(beatmap.host._id.toString());
        }
        for (const task of beatmap.tasks || []) {
            for (const mapper of task.mappers || []) {
                userIds.add(mapper._id.toString());
            }
        }
    }
    const changelog = [];
    for (const id of [...userIds]) {
        const user = await user_1.UserModel.findById(id).orFail();
        const pointsBefore = user.totalPoints;
        const pointsAfter = await (0, points_1.updateUserPoints)(id);
        if (pointsBefore === pointsAfter) {
            changelog.push(`${user.username}: ${pointsBefore} (unchanged)`);
        }
        else {
            changelog.push(`${user.username}: ${pointsBefore} -> ${pointsAfter}`);
        }
    }
    res.json({ success: `processed points for ${userIds.size} users\n${changelog.join('\n')}` });
});
exports.default = adminMissionsRouter;
