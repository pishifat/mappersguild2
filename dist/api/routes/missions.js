"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const momentum_json_1 = __importDefault(require("../../momentum.json"));
const middlewares_1 = require("../helpers/middlewares");
const mission_1 = require("../models/mission");
const log_1 = require("../models/log");
const beatmap_1 = require("../models/beatmap/beatmap");
const spentPoints_1 = require("../models/spentPoints");
const spentPoints_2 = require("../../interfaces/spentPoints");
const user_1 = require("../models/user");
const mission_2 = require("../../interfaces/mission");
const log_2 = require("../../interfaces/log");
const beatmap_2 = require("../../interfaces/beatmap/beatmap");
const middlewares_2 = require("./beatmaps/middlewares");
const featuredArtist_1 = require("../models/featuredArtist");
const featuredSong_1 = require("../models/featuredSong");
const discordApi_1 = require("../helpers/discordApi");
const points_1 = require("../helpers/points");
const momentumHelpers_1 = require("../helpers/momentumHelpers");
const missionsRouter = express_1.default.Router();
missionsRouter.use(middlewares_1.isLoggedIn);
async function isEditable(req, res, next) {
    const id = req.params.id || req.params.missionId;
    if (!id)
        return res.json({ error: 'Invalid' });
    const mission = await mission_1.MissionModel.defaultFindByIdOrFail(id);
    if (mission.status !== mission_2.MissionStatus.Open && res.locals.userRequest.osuId !== 3178418) {
        return res.json({ error: 'Unauthorized' });
    }
    res.locals.mission = mission;
    next();
}
/* GET missions */
missionsRouter.get('/relevantInfo', async (req, res) => {
    const [missions, beatmaps] = await Promise.all([
        mission_1.MissionModel
            .find({
            status: mission_2.MissionStatus.Open,
            openingAnnounced: true,
        })
            .populate([
            { path: 'artists', select: 'label osuId' },
            { path: 'momentumSecretUsers', select: 'username osuId' },
            {
                path: 'associatedMaps',
                select: 'song host status url createdAt rankedDate isMomentumTeamBeatmap',
                populate: {
                    path: 'song host',
                    select: 'artist title username osuId momentumStarterRole momentumTeamRole',
                },
            },
            {
                path: 'winningBeatmaps',
                select: '_id',
            },
            {
                path: 'invalidBeatmaps',
                select: '_id',
            },
        ])
            .sort({ tier: 1, name: 1, createdAt: -1 }),
        beatmap_1.BeatmapModel
            .find({
            host: req.session.mongoId,
            status: { $ne: beatmap_2.BeatmapStatus.Ranked },
            $or: [
                { quest: { $exists: false } },
                { quest: undefined },
            ],
            mission: { $exists: false },
        })
            .defaultPopulate(),
    ]);
    res.json({
        missions,
        beatmaps,
    });
});
/* GET inactive missions */
missionsRouter.get('/loadInactiveMissions', async (req, res) => {
    const missions = await mission_1.MissionModel
        .find({
        status: mission_2.MissionStatus.Closed,
        openingAnnounced: true,
    })
        .defaultPopulate()
        .sort({ tier: 1, createdAt: -1 });
    res.json({ missions });
});
/* GET mission load from URL */
missionsRouter.get('/searchOnLoad/:id', async (req, res) => {
    const urlMission = await mission_1.MissionModel.findOne({ _id: req.params.id, status: { $ne: mission_2.MissionStatus.Hidden } }).defaultPopulate();
    if (!urlMission) {
        return res.json({ error: 'Mission ID does not exist!' });
    }
    res.json(urlMission);
});
async function getClassifiedEligibleSongIds() {
    const eligibleArtists = await featuredArtist_1.FeaturedArtistModel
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
    const eligibleSongIds = new Set();
    for (const artist of eligibleArtists) {
        for (const song of artist.songs) {
            if (song.isExcludedFromClassified || !song.oszUrl)
                continue;
            eligibleSongIds.add(song.id);
        }
    }
    return eligibleSongIds;
}
function meetsRequirements(mission, user, beatmap) {
    /* user requirements */
    if ((mission.userMaximumRankedBeatmapsCount || mission.userMaximumRankedBeatmapsCount == 0) && (user.rankedBeatmapsCount > mission.userMaximumRankedBeatmapsCount)) {
        return false;
    }
    if (mission.userMaximumGlobalRank && (user.globalRank < mission.userMaximumGlobalRank)) {
        return false;
    }
    let modePp = 0;
    switch (beatmap.mode) {
        case 'osu':
            modePp = user.ppOsu;
            break;
        case 'taiko':
            modePp = user.ppTaiko;
            break;
        case 'catch':
            modePp = user.ppCatch;
            break;
        case 'mania':
            modePp = user.ppMania;
            break;
        default:
            modePp = user.pp;
    }
    if (mission.userMaximumPp && (modePp > mission.userMaximumPp)) {
        return false;
    }
    if (mission.userMinimumPp && (modePp < mission.userMinimumPp)) {
        return false;
    }
    /* beatmap requirements */
    const submissionDate = beatmap.submissionDate;
    const favorites = beatmap.favorites;
    const playCount = beatmap.playCount;
    if (submissionDate && mission.beatmapEarliestSubmissionDate && (new Date(submissionDate) < new Date(mission.beatmapEarliestSubmissionDate))) {
        return false;
    }
    if (submissionDate && mission.beatmapLatestSubmissionDate && (new Date(submissionDate) > new Date(mission.beatmapLatestSubmissionDate))) {
        return false;
    }
    if (favorites && playCount && mission.beatmapMinimumFavorites && mission.beatmapMinimumPlayCount && favorites < mission.beatmapMinimumFavorites && playCount < mission.beatmapMinimumPlayCount) {
        return false;
    }
    return true;
}
/* GET open missions */
missionsRouter.get('/open/:mode/:id', async (req, res) => {
    const user = await user_1.UserModel.findById(req.session.mongoId).orFail();
    const query = {
        status: mission_2.MissionStatus.Open,
        openingAnnounced: true,
    };
    if (req.params.mode !== beatmap_2.BeatmapMode.Hybrid) {
        query.modes = req.params.mode;
    }
    const [missions, beatmap] = await Promise.all([
        mission_1.MissionModel
            .find(query)
            .defaultPopulate()
            .sortByLatest(),
        beatmap_1.BeatmapModel
            .findById(req.params.id)
            .orFail(),
    ]);
    const filteredMissions = missions.filter(m => meetsRequirements(m, user, beatmap));
    res.json(filteredMissions);
});
/* POST add beatmap to mission */
missionsRouter.post('/:missionId/:mapId/addBeatmapToMission', isEditable, middlewares_2.isValidBeatmap, middlewares_2.isBeatmapHost, async (req, res) => {
    const mission = res.locals.mission;
    const beatmap = res.locals.beatmap;
    if (beatmap.quest || beatmap.mission) {
        return res.json({ error: 'Beatmap assigned to a quest/mission already!' });
    }
    const beatmapValidated = meetsRequirements(mission, res.locals.userRequest, beatmap);
    if (!beatmapValidated) {
        return res.json({ error: 'Beatmap does not meet quest requirements' });
    }
    if (!mission.modes.includes(beatmap.mode) && beatmap.mode !== beatmap_2.BeatmapMode.Hybrid) {
        return res.json({ error: 'Mode not allowed for this quest' });
    }
    if (mission.artists && mission.artists.length) {
        const artistIds = mission.artists.map(a => a._id);
        const artists = await featuredArtist_1.FeaturedArtistModel.find({ _id: { $in: artistIds } }).populate('songs').orFail();
        const songIds = [];
        for (const artist of artists) {
            for (const song of artist.songs) {
                songIds.push(song.id);
            }
        }
        if (!songIds.includes(beatmap.song.id)) {
            return res.json({ error: 'Song not applicable to this quest!' });
        }
    }
    await beatmap_1.BeatmapModel
        .findByIdAndUpdate(req.params.mapId, { mission: mission._id, quest: undefined })
        .defaultPopulate()
        .orFail();
    const updatedMission = await mission_1.MissionModel.findById(req.params.missionId).defaultPopulate().orFail();
    res.json(updatedMission);
    log_1.LogModel.generate(req.session?.mongoId, `added "${beatmap.song.artist} - ${beatmap.song.title}" to mission "${mission.name}"`, log_2.LogCategory.Mission);
});
/* POST add beatmap to mission */
missionsRouter.post('/:missionId/:mapId/removeBeatmapFromMission', isEditable, middlewares_2.isValidBeatmap, middlewares_2.isBeatmapHost, async (req, res) => {
    const mission = res.locals.mission;
    const beatmap = res.locals.beatmap;
    const invalidBeatmapIds = mission.invalidBeatmaps.map(b => b.id);
    const alreadyInvalid = invalidBeatmapIds.includes(req.params.mapId);
    if (alreadyInvalid) {
        await mission_1.MissionModel.findByIdAndUpdate(req.params.missionId, { $pull: { invalidBeatmaps: req.params.mapId } });
    }
    res.locals.beatmap.mission = undefined;
    res.locals.beatmap.quest = undefined;
    await res.locals.beatmap.save();
    const updatedMission = await mission_1.MissionModel.findById(req.params.missionId).defaultPopulate().orFail();
    res.json(updatedMission);
    log_1.LogModel.generate(req.session?.mongoId, `removed "${beatmap.song.artist} - ${beatmap.song.title}" from mission "${mission.name}"`, log_2.LogCategory.Mission);
});
/* POST findShowcaseMissionSong */
missionsRouter.post('/:missionId/findShowcaseMissionSong', isEditable, async (req, res) => {
    const mission = res.locals.mission;
    const user = await user_1.UserModel.findById(req.session.mongoId).orFail();
    if (mission.userMinimumRank && user.rank < mission.userMinimumRank) {
        return res.json({ error: `Song not loaded. Your MG rank is too low for this quest.` });
    }
    const missionWithSongs = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionSongs',
        populate: {
            path: 'song user',
        },
    })
        .orFail();
    const userExists = missionWithSongs.showcaseMissionSongs.find(s => s.user.id == user.id);
    if (userExists) {
        if (user.availablePoints < 35) { // rerolling costs 35
            return res.json({ error: 'Not enough available points!' });
        }
        await spentPoints_1.SpentPointsModel.generate(spentPoints_2.SpentPointsCategory.RerollShowcaseMissionSong, req.session.mongoId, null, mission.id);
        await (0, points_1.updateUserPoints)(req.session.mongoId);
        const previousArtist = await featuredArtist_1.FeaturedArtistModel.findOne({ songs: userExists.song }).orFail();
        await featuredArtist_1.FeaturedArtistModel.findByIdAndUpdate(previousArtist.id, { $pull: { showcaseMappers: user._id } });
    }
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
    let finalSong;
    let count = 0;
    while (!finalSong) {
        const artistIndex = Math.floor(Math.random() * (artists.length));
        const artist = artists[artistIndex];
        const songIndex = Math.floor(Math.random() * (artist.songs.length));
        const song = artist.songs[songIndex];
        const songSelected = missionWithSongs.showcaseMissionSongs.some(s => s.song.id == song.id);
        if (!song.isExcludedFromClassified && (!songSelected || count > 400)) { // if there's no songs left, it'll choose a duplicate song. this probably won't matter
            finalSong = song;
            await featuredArtist_1.FeaturedArtistModel.findByIdAndUpdate(artist.id, { $push: { showcaseMappers: user._id } });
        }
        count++;
    }
    if (userExists) {
        const i = missionWithSongs.showcaseMissionSongs.findIndex(s => s.user.id == user.id); // guaranteed to exist
        missionWithSongs.showcaseMissionSongs[i].song = finalSong;
        await missionWithSongs.save();
    }
    else {
        mission.showcaseMissionSongs.push({
            user: req.session.mongoId,
            song: finalSong.id,
        });
        await mission.save();
    }
    const updatedMission = await mission_1.MissionModel.findById(req.params.missionId).defaultPopulate().orFail();
    res.json(updatedMission);
    await (0, discordApi_1.devWebhookPost)([{
            title: `showcase mission song ${userExists ? 'rerolled' : 'selected'}`,
            color: userExists ? discordApi_1.webhookColors.lightGreen : discordApi_1.webhookColors.lightOrange,
            description: `[**${user.username}**](https://osu.ppy.sh/users/${user.osuId}) selected **${finalSong.artist} - ${finalSong.title}** for **${mission.name}** priority quest`,
        }]);
    log_1.LogModel.generate(req.session?.mongoId, `${userExists ? 'rerolled' : 'found'} showcase mission song`, log_2.LogCategory.Mission);
});
/* POST findShowcaseMissionArtist */
missionsRouter.post('/:missionId/findShowcaseMissionArtist', isEditable, async (req, res) => {
    const mission = res.locals.mission;
    const user = await user_1.UserModel.findById(req.session.mongoId).orFail();
    if (mission.userMinimumRank && user.rank < mission.userMinimumRank) {
        return res.json({ error: `Artist not loaded. Your MG rank is too low for this quest.` });
    }
    const missionWithArtists = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionArtists',
        populate: {
            path: 'artist user',
        },
    })
        .orFail();
    const userExists = missionWithArtists.showcaseMissionArtists.find(a => a.user.id == user.id);
    if (userExists) {
        // This is a reroll - check points and cost
        const rerollCount = await spentPoints_1.SpentPointsModel.countDocuments({
            user: user.id,
            mission: mission.id,
            category: spentPoints_2.SpentPointsCategory.RerollShowcaseMissionArtist,
        });
        const rerollCost = 10 * Math.pow(2, rerollCount);
        if (user.availablePoints < rerollCost) {
            return res.json({ error: 'Not enough available points!' });
        }
        await spentPoints_1.SpentPointsModel.generate(spentPoints_2.SpentPointsCategory.RerollShowcaseMissionArtist, req.session.mongoId, null, mission.id);
        await (0, points_1.updateUserPoints)(req.session.mongoId);
        const previousArtist = userExists.artist;
        await featuredArtist_1.FeaturedArtistModel.findByIdAndUpdate(previousArtist.id, { $pull: { showcaseMappers: user._id } });
    }
    const artists = await featuredArtist_1.FeaturedArtistModel
        .find({
        $or: [
            { osuId: 0 },
            { osuId: { $exists: false } },
        ],
        songsTimed: true,
        hasRankedMaps: { $ne: true },
        songs: { $exists: true, $ne: [] },
        _id: { $nin: user.previouslyRolledArtists || [] },
    })
        .defaultPopulateWithSongs();
    if (artists.length === 0) {
        return res.json({ error: 'No available artists remaining. Talk to pishifat because something probably went wrong.' });
    }
    const artistIndex = Math.floor(Math.random() * (artists.length));
    const artist = artists[artistIndex];
    await featuredArtist_1.FeaturedArtistModel.findByIdAndUpdate(artist.id, { $push: { showcaseMappers: user._id } });
    // Add artist to user's previously rolled artists list
    await user_1.UserModel.findByIdAndUpdate(user.id, { $addToSet: { previouslyRolledArtists: artist._id } });
    if (userExists) {
        const i = missionWithArtists.showcaseMissionArtists.findIndex(a => a.user.id == user.id);
        missionWithArtists.showcaseMissionArtists[i].artist = artist;
        await missionWithArtists.save();
    }
    else {
        mission.showcaseMissionArtists.push({
            user: req.session.mongoId,
            artist,
        });
        await mission.save();
    }
    const updatedMission = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionArtists',
        populate: [
            {
                path: 'artist',
                populate: {
                    path: 'songs',
                },
            },
            {
                path: 'user',
            },
        ],
    })
        .orFail();
    res.json(updatedMission);
    await (0, discordApi_1.devWebhookPost)([{
            title: `showcase mission artist ${userExists ? 'rerolled' : 'selected'}`,
            color: userExists ? discordApi_1.webhookColors.lightGreen : discordApi_1.webhookColors.lightOrange,
            description: `[**${user.username}**](https://osu.ppy.sh/users/${user.osuId}) selected **${artist.label}** for **${mission.name}** priority quest`,
        }]);
    log_1.LogModel.generate(req.session?.mongoId, `${userExists ? 'rerolled' : 'selected'} showcase mission artist`, log_2.LogCategory.Mission);
});
/* GET findSelectedShowcaseMissionSong */
missionsRouter.get('/:missionId/findSelectedShowcaseMissionSong', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionSongs',
        populate: {
            path: 'song user',
        },
    })
        .orFail();
    const song = mission.showcaseMissionSongs.find(s => s.user.id == req.session.mongoId);
    res.json(song);
});
/* GET findSelectedShowcaseMissionArtist */
missionsRouter.get('/:missionId/findSelectedShowcaseMissionArtist', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionArtists',
        populate: [
            {
                path: 'artist',
                populate: {
                    path: 'songs',
                    populate: {
                        path: 'songShowcaseMappers',
                    },
                },
            },
            {
                path: 'user',
            },
        ],
    })
        .orFail();
    const artist = mission.showcaseMissionArtists.find(a => a.user.id == req.session.mongoId);
    res.json(artist);
});
/* GET artist reroll count */
missionsRouter.get('/:missionId/getArtistRerollCount', async (req, res) => {
    const rerollCount = await spentPoints_1.SpentPointsModel.countDocuments({
        user: req.session.mongoId,
        mission: req.params.missionId,
        category: spentPoints_2.SpentPointsCategory.RerollShowcaseMissionArtist,
    });
    res.json(rerollCount);
});
/* POST add song showcase mapper */
missionsRouter.post('/addSongShowcaseMapper/:artistId/:songId', async (req, res) => {
    const [artist, song] = await Promise.all([
        featuredArtist_1.FeaturedArtistModel
            .findById(req.params.artistId)
            .defaultPopulateWithSongs()
            .orFail(),
        featuredSong_1.FeaturedSongModel
            .findById(req.params.songId)
            .defaultPopulate()
            .orFail(),
    ]);
    const showcaseMapperIds = artist.showcaseMappers.map(u => u.id);
    if (!showcaseMapperIds.includes(req.session.mongoId)) {
        return res.json({ error: 'Not marked as interested in artist' });
    }
    const songShowcaseMapperIds = song.songShowcaseMappers.map(u => u.id);
    if (songShowcaseMapperIds.includes(req.session.mongoId)) {
        return res.json({ error: 'Already marked for song. Try refreshing!' });
    }
    song.songShowcaseMappers.push(req.session.mongoId);
    await song.save();
    const newArtist = await featuredArtist_1.FeaturedArtistModel
        .findById(req.params.artistId)
        .defaultPopulateWithSongs()
        .orFail();
    res.json(newArtist);
    (0, discordApi_1.devWebhookPost)([{
            author: {
                name: res.locals.userRequest.username,
                url: `https://osu.ppy.sh/users/${res.locals.userRequest.osuId}`,
                icon_url: `https://a.ppy.sh/${res.locals.userRequest.osuId}`,
            },
            color: discordApi_1.webhookColors.lightGreen,
            description: `Added interest in **song:** [**${song.artist} - ${song.title}**](https://mappersguild.com/artists)`,
        }]);
});
/* POST findShowcaseMissionSongByTag */
missionsRouter.post('/:missionId/findShowcaseMissionSongByTag', isEditable, async (req, res) => {
    const mission = res.locals.mission;
    const user = await user_1.UserModel.findById(req.session.mongoId).orFail();
    if (mission.userMinimumRank && user.rank < mission.userMinimumRank) {
        return res.json({ error: `Songs not loaded. Your MG rank is too low for this quest.` });
    }
    const missionWithSongs = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionSongsByGenre',
        populate: {
            path: 'songs previouslySelectedSongs',
        },
    })
        .orFail();
    const userEntry = missionWithSongs.showcaseMissionSongsByGenre.find((e) => e.user.toString() == user.id || (e.user.id && e.user.id == user.id));
    const songIndex = req.body.songIndex;
    const isReroll = userEntry && songIndex !== undefined;
    if (isReroll) {
        const rerollCount = await spentPoints_1.SpentPointsModel.countDocuments({
            user: user.id,
            mission: mission.id,
            category: spentPoints_2.SpentPointsCategory.RerollShowcaseMissionSongByTag,
        });
        const rerollCost = (rerollCount + 1) * 2;
        if (user.availablePoints < rerollCost) {
            return res.json({ error: 'Not enough available points!' });
        }
        const previouslySelectedSongIds = userEntry.previouslySelectedSongs.map((s) => s.id || s.toString());
        const currentSongIds = userEntry.songs.map((s) => s.id || s.toString());
        const songToReplace = userEntry.songs[songIndex];
        if (!songToReplace) {
            return res.json({ error: 'Invalid song index.' });
        }
        const otherCurrentSongIds = currentSongIds.filter((_, i) => i !== songIndex);
        const [otherSongs, replacedSong] = await Promise.all([
            featuredSong_1.FeaturedSongModel.find({ _id: { $in: otherCurrentSongIds } }),
            featuredSong_1.FeaturedSongModel.findById(songToReplace._id || songToReplace),
        ]);
        const avoidArtistNames = [
            ...otherSongs.map((s) => s.artist),
            ...(replacedSong ? [replacedSong.artist] : []),
        ];
        const excludedIds = [...previouslySelectedSongIds, ...currentSongIds];
        const tag = req.body.tag;
        const tagQuery = tag ? { tags: tag } : {};
        const eligibleSongIds = await getClassifiedEligibleSongIds();
        const availableSongs = (await featuredSong_1.FeaturedSongModel.find({
            ...tagQuery,
            isExcludedFromClassified: { $ne: true },
            _id: { $nin: excludedIds },
        })).filter(s => eligibleSongIds.has(s.id));
        if (!availableSongs.length) {
            return res.json({ error: `You've already seen every available song in this category!` });
        }
        await spentPoints_1.SpentPointsModel.generate(spentPoints_2.SpentPointsCategory.RerollShowcaseMissionSongByTag, req.session.mongoId, null, mission.id);
        await (0, points_1.updateUserPoints)(req.session.mongoId);
        const preferred = availableSongs.filter(s => !avoidArtistNames.includes(s.artist));
        const pool = preferred.length ? preferred : availableSongs;
        const newSong = pool[Math.floor(Math.random() * pool.length)];
        const missionDoc = await mission_1.MissionModel.findById(req.params.missionId).orFail();
        const entryIndex = missionDoc.showcaseMissionSongsByGenre.findIndex((e) => e.user.toString() == user.id || (e.user.id && e.user.id == user.id));
        if (entryIndex === -1) {
            return res.json({ error: 'Entry not found.' });
        }
        missionDoc.showcaseMissionSongsByGenre[entryIndex].previouslySelectedSongs.push(songToReplace._id || songToReplace);
        missionDoc.showcaseMissionSongsByGenre[entryIndex].songs[songIndex] = newSong._id;
        await missionDoc.save();
        await (0, discordApi_1.devWebhookPost)([{
                title: `genre showcase mission song rerolled`,
                color: discordApi_1.webhookColors.lightGreen,
                description: `[**${user.username}**](https://osu.ppy.sh/users/${user.osuId}) rerolled for genre **${tag}** in **${mission.name}** priority quest (${rerollCost} points)\n- **Previous:** ${replacedSong ? `${replacedSong.artist} - ${replacedSong.title}` : 'unknown'}\n- **New:** ${newSong.artist} - ${newSong.title}`,
            }]);
        log_1.LogModel.generate(req.session?.mongoId, `rerolled genre showcase mission song`, log_2.LogCategory.Mission);
    }
    else {
        if (!req.body.tag) {
            return res.json({ error: 'No genre selected.' });
        }
        const tag = req.body.tag;
        const eligibleSongIds = await getClassifiedEligibleSongIds();
        const allSongsWithTag = (await featuredSong_1.FeaturedSongModel.find({
            tags: tag,
            isExcludedFromClassified: { $ne: true },
        })).filter(s => eligibleSongIds.has(s.id));
        if (!allSongsWithTag.length) {
            return res.json({ error: 'No songs available for this genre.' });
        }
        const selectedSongs = [];
        const artistGroups = new Map();
        for (const song of allSongsWithTag) {
            if (!artistGroups.has(song.artist)) {
                artistGroups.set(song.artist, []);
            }
            artistGroups.get(song.artist).push(song);
        }
        const artists = [...artistGroups.keys()];
        const shuffledArtists = artists.sort(() => Math.random() - 0.5);
        for (const artistName of shuffledArtists) {
            if (selectedSongs.length >= 3)
                break;
            const artistSongs = artistGroups.get(artistName);
            const song = artistSongs[Math.floor(Math.random() * artistSongs.length)];
            selectedSongs.push(song);
        }
        // fill remaining slots if fewer than 3 artists
        if (selectedSongs.length < 3) {
            const selectedIds = selectedSongs.map(s => s.id);
            const remaining = allSongsWithTag.filter(s => !selectedIds.includes(s.id));
            const shuffled = remaining.sort(() => Math.random() - 0.5);
            for (const song of shuffled) {
                if (selectedSongs.length >= 3)
                    break;
                selectedSongs.push(song);
            }
        }
        const missionDoc = await mission_1.MissionModel.findById(req.params.missionId).orFail();
        missionDoc.showcaseMissionSongsByGenre.push({
            user: req.session.mongoId,
            songs: selectedSongs.map(s => s._id),
            previouslySelectedSongs: [],
        });
        await missionDoc.save();
        const songList = selectedSongs.map(s => `- ${s.artist} - ${s.title}`).join('\n');
        await (0, discordApi_1.devWebhookPost)([{
                title: `genre showcase mission songs selected`,
                color: discordApi_1.webhookColors.lightOrange,
                description: `[**${user.username}**](https://osu.ppy.sh/users/${user.osuId}) selected songs for genre **${tag}** in **${mission.name}** priority quest\n${songList}`,
            }]);
        log_1.LogModel.generate(req.session?.mongoId, `selected genre showcase mission songs`, log_2.LogCategory.Mission);
    }
    const updatedEntry = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionSongsByGenre',
        populate: {
            path: 'songs previouslySelectedSongs',
        },
    })
        .orFail();
    const entry = updatedEntry.showcaseMissionSongsByGenre.find((e) => e.user.toString() == user.id || (e.user.id && e.user.id == user.id));
    const updatedUser = await user_1.UserModel.findById(req.session.mongoId).orFail();
    res.json({ entry, availablePoints: updatedUser.availablePoints });
});
/* GET findSelectedShowcaseMissionSongsByTag */
missionsRouter.get('/:missionId/findSelectedShowcaseMissionSongsByTag', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionSongsByGenre',
        populate: {
            path: 'songs',
        },
    })
        .orFail();
    const entry = mission.showcaseMissionSongsByGenre.find((e) => e.user.toString() == req.session.mongoId || (e.user.id && e.user.id == req.session.mongoId));
    res.json(entry);
});
/* GET findAllSelectedShowcaseMissionSongsByTag */
missionsRouter.get('/:missionId/findAllSelectedShowcaseMissionSongsByTag', async (req, res) => {
    const mission = await mission_1.MissionModel
        .findById(req.params.missionId)
        .populate({
        path: 'showcaseMissionSongsByGenre',
        populate: {
            path: 'songs',
        },
    })
        .orFail();
    const entry = mission.showcaseMissionSongsByGenre.find((e) => e.user.toString() == req.session.mongoId || (e.user.id && e.user.id == req.session.mongoId));
    res.json(entry || null);
});
/* GET genre song reroll count */
missionsRouter.get('/:missionId/getGenreSongRerollCount', async (req, res) => {
    const rerollCount = await spentPoints_1.SpentPointsModel.countDocuments({
        user: req.session.mongoId,
        mission: req.params.missionId,
        category: spentPoints_2.SpentPointsCategory.RerollShowcaseMissionSongByTag,
    });
    res.json(rerollCount);
});
/* POST remove song showcase mapper */
missionsRouter.post('/removeSongShowcaseMapper/:artistId/:songId', async (req, res) => {
    const song = await featuredSong_1.FeaturedSongModel
        .findById(req.params.songId)
        .defaultPopulate()
        .orFail();
    const songShowcaseMapperIds = song.songShowcaseMappers.map(u => u.id);
    const i = songShowcaseMapperIds.indexOf(req.session.mongoId);
    if (i == -1) {
        return res.json({ error: 'Not marked for song. Try refreshing!' });
    }
    song.songShowcaseMappers.splice(i, 1);
    await song.save();
    const artist = await featuredArtist_1.FeaturedArtistModel
        .findById(req.params.artistId)
        .defaultPopulateWithSongs()
        .orFail();
    res.json(artist);
    (0, discordApi_1.devWebhookPost)([{
            author: {
                name: `${res.locals.userRequest.username}`,
                url: `https://osu.ppy.sh/users/${res.locals.userRequest.osuId}`,
                icon_url: `https://a.ppy.sh/${res.locals.userRequest.osuId}`,
            },
            color: discordApi_1.webhookColors.lightRed,
            description: `Removed interest in **song:** [**${song.artist} - ${song.title}**](https://mappersguild.com/artists)`,
        }]);
});
/* POST submit secret for momentum priority quest */
missionsRouter.post('/:missionId/submitSecret', async (req, res) => {
    return res.json({ text: 'MG output is temporarily unavailable.', type: 'secondary' });
    const userInput = (req.body.userInput || '').toLowerCase().trim();
    const user = await user_1.UserModel.findById(req.session.mongoId).orFail();
    const userRole = user.momentumStarterRole;
    let userTeamRole = user.momentumTeamRole;
    let mission = await mission_1.MissionModel.findById(req.params.missionId).defaultPopulate().orFail();
    (0, discordApi_1.devWebhookPost)([{
            author: {
                name: `${user.username}`,
                url: `https://osu.ppy.sh/users/${user.osuId}`,
                icon_url: `https://a.ppy.sh/${user.osuId}`,
            },
            color: discordApi_1.webhookColors.lightRed,
            description: `input: **${req.body.userInput || ''}**\n${userRole ? 'role: **' + userRole + '**' : ''}\n${userTeamRole ? 'team role: **' + userTeamRole + '**' : ''}`,
        }]);
    // for output text
    const matchedSecret = momentum_json_1.default.secrets.find(entry => entry.keys.some(key => key.toLowerCase() === userInput));
    if (!matchedSecret || (matchedSecret.hasPrerequisite && !(0, momentumHelpers_1.hasPrerequisite)(user))) {
        const updatedUser = await user_1.UserModel.findByIdAndUpdate(req.session.mongoId, { $inc: { secretsAttempted: 1 } }).orFail();
        if (updatedUser.secretsAttempted >= 100) {
            return res.json({ text: 'Permission denied. Too many attempts.', type: 'danger' });
        }
        if (updatedUser.secretsAttempted >= 90) {
            return res.json({ text: `Permission denied. ${100 - updatedUser.secretsAttempted} attempts remaining today.`, type: 'danger' });
        }
        return res.json({ text: 'Permission denied.', type: 'danger' });
    }
    const requiresMatchingRole = matchedSecret.matchUserRole === true;
    const requiresUserRole = matchedSecret.text.includes('{{userRole}}');
    if (requiresUserRole && !userRole) {
        return res.json({
            text: 'Invalid clearance.',
            secretText: 'You have no STARTER ROLE. You can earn one by completing a different priority quest. WINNERS are marked in the first week of each month. If MOMENTUM increases before then, it will be too late.',
            type: 'warning',
        });
    }
    if (requiresMatchingRole && userRole !== userInput) {
        return res.json({
            text: 'Invalid clearance.',
            secretText: 'Not your STARTER ROLE.',
            type: 'warning',
        });
    }
    // check if user completed starter role
    const completedStarterRole = mission.winningBeatmaps.some(beatmap => beatmap.host.id === user.id && beatmap.isMomentumTeamBeatmap !== true);
    const requiresCompletedStarterRole = matchedSecret.requiresCompletedStarterRole === true;
    const bypass = [16039064, 35619347, 29847781].includes(req.session.osuId); // you already know why...
    if (!bypass && requiresCompletedStarterRole && !completedStarterRole) {
        return res.json({
            text: 'Invalid clearance.',
            secretText: 'Fulfill a STARTER ROLE first.',
            type: 'warning',
        });
    }
    // insider action
    if (matchedSecret.action === 'insider') {
        const hasInsiderRole = ['insider', 'duplicator'].includes(userRole);
        if (!hasInsiderRole) {
            return res.json({
                text: 'Invalid clearance.',
                secretText: 'You are not INSIDER.',
                type: 'warning',
            });
        }
        user.isConfirmedInsider = true;
        await user.save();
    }
    // select (team) action. requires requiresCompletedStarterRole (returns earlier if false)
    if (matchedSecret.action === 'select') {
        const hasWinningTeamBeatmap = mission.winningBeatmaps.some(beatmap => beatmap.host.id === user.id && beatmap.isMomentumTeamBeatmap === true);
        if (hasWinningTeamBeatmap) {
            return res.json({ text: `Permission denied. Your TEAM ${userTeamRole.toUpperCase()} map is already ranked and marked as "winner".`, type: 'danger' });
        }
        userTeamRole = userInput.replace('select ', '');
        await user_1.UserModel.findByIdAndUpdate(req.session.mongoId, { momentumTeamRole: userTeamRole }).orFail();
    }
    // increase momentum action
    const increaseMomentum = matchedSecret.action === 'increaseMomentum';
    if (increaseMomentum) {
        mission = await mission_1.MissionModel.findByIdAndUpdate(req.params.missionId, { $addToSet: { momentumSecretUsers: user._id } }).defaultPopulate().orFail();
    }
    const roleDescription = momentum_json_1.default.roleDescriptions[userRole];
    const temperature = matchedSecret.text.includes('{{temperature}}') ? await (0, momentumHelpers_1.findTemperature)('current') : 0;
    const forecastTemperature = matchedSecret.text.includes('{{forecastTemperature}}') ? await (0, momentumHelpers_1.findTemperature)('forecast') : 0;
    const requiresBalanceRankedCounts = ['{{osuRanked}}', '{{taikoRanked}}', '{{catchRanked}}', '{{maniaRanked}}'].some(placeholder => matchedSecret.text.includes(placeholder));
    const balanceRankedCounts = requiresBalanceRankedCounts ? await (0, momentumHelpers_1.findBalanceRankedCounts)() : { osu: 0, taiko: 0, catch: 0, mania: 0 };
    const requiresLocaleStats = ['{{localeRanked}}', '{{localeCountry}}'].some(placeholder => matchedSecret.text.includes(placeholder));
    const localeStats = requiresLocaleStats ? await (0, momentumHelpers_1.findLocaleStats)() : { localeRanked: 0, localeCountry: null };
    const restraintRanked = matchedSecret.text.includes('{{restraintRanked}}') ? await (0, momentumHelpers_1.findRestraintRanked)() : 0;
    const diversityRanked = matchedSecret.text.includes('{{diversityRanked}}') ? await (0, momentumHelpers_1.findDiversityRanked)() : 0;
    const totalStars = matchedSecret.text.includes('{{totalStars}}') ? await (0, momentumHelpers_1.findTotalStars)() : 0;
    const secretText = matchedSecret.text
        .replace('{{userRole}}', userRole?.toUpperCase() ?? '')
        .replace('{{userTeamRole}}', userTeamRole?.toUpperCase() ?? '???')
        .replace('{{roleDescription}}', roleDescription ?? '')
        .replace('{{currentDate}}', new Date().toISOString().slice(0, 10))
        .replace('{{temperature}}', temperature.toString())
        .replace('{{forecastTemperature}}', forecastTemperature.toString())
        .replace('{{osuRanked}}', balanceRankedCounts.osu.toString())
        .replace('{{taikoRanked}}', balanceRankedCounts.taiko.toString())
        .replace('{{catchRanked}}', balanceRankedCounts.catch.toString())
        .replace('{{maniaRanked}}', balanceRankedCounts.mania.toString())
        .replace('{{localeRanked}}', localeStats.localeRanked.toString())
        .replace('{{localeCountry}}', localeStats.localeCountry ?? 'TBD country')
        .replace('{{restraintRanked}}', restraintRanked.toString())
        .replace('{{diversityRanked}}', diversityRanked.toString())
        .replace('{{totalStars}}', totalStars.toFixed(2));
    res.json({
        text: 'Permission granted.',
        secretText,
        type: 'success',
        action: matchedSecret.action,
        mission: increaseMomentum ? mission : null,
    });
});
/* GET find songs for momentum priority quest */
missionsRouter.get('/:missionId/findMomentumArtist', async (req, res) => {
    const user = await user_1.UserModel.findById(req.session.mongoId).orFail();
    const isMomentumInsider = ['insider', 'duplicator'].includes(user.momentumStarterRole);
    const isConfirmedInsider = user.isConfirmedInsider;
    if (!isMomentumInsider || !isConfirmedInsider) {
        return res.json({ unlocked: false });
    }
    const artist = await featuredArtist_1.FeaturedArtistModel.findOne({ isMomentum: true }).defaultPopulateWithSongs().orFail();
    res.json({ unlocked: true, artist });
});
/* GET count of users with a momentum starter role */
missionsRouter.get('/momentumStarterRoleCount', async (req, res) => {
    const count = await user_1.UserModel.countDocuments({ momentumStarterRole: { $exists: true } });
    res.json(count);
});
exports.default = missionsRouter;
