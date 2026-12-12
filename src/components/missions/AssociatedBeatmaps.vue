<template>
    <div>
        <b>Associated maps:</b>
        <ul v-if="mission.associatedMaps && mission.associatedMaps.length" class="ps-3 mb-0 list-unstyled">
            <li
                v-for="(map, index) in (showFullbeatmaps ? fullBeatmaps : partialBeatmaps)"
                :key="map.id"
                class="text-secondary"
                :class="{
                    'opacity-50': isDimmedHostMap(index),
                    'bg-success bg-opacity-25': isAdminPage && isWinningBeatmap(map.id) && !isRankedBeforeCreation(map),
                    'bg-danger bg-opacity-25': isAdminPage && isInvalidBeatmap(map.id),
                    'bg-info bg-opacity-50': isAdminPage && isRankedBeforeCreation(map),
                }"
            >
                <i
                    v-bs-tooltip="map.status"
                    class="fas me-1"
                    :class="[`text-${map.status.toLowerCase()}`, findIcon(map.status)]"
                />
                <a v-if="map.url" :href="map.url" target="_blank">
                    {{ map.song.artist }} - {{ map.song.title }}
                </a>
                <span v-else>{{ map.song.artist }} - {{ map.song.title }}</span>
                by
                <user-link :user="map.host" />
                <!-- delete map from list -->
                <span v-if="(loggedInUser.id == map.host.id && mission.status == 'open') || isAdminPage" class="small">
                    <a
                        v-if="confirmDelete != map.id"
                        href="#"
                        class="text-danger"
                        @click.prevent="confirmDelete = map.id"
                    >
                        delete
                    </a>
                    <a
                        v-else
                        :class="processing ? 'opacity-50 pe-none' : 'text-danger'"
                        href="#"
                        @click.prevent="removeBeatmapFromMission(map.id, $event)"
                    >
                        confirm
                    </a>
                </span>
                <!-- mark map as winner -->
                <span v-if="loggedInUser.group == 'admin' && isAdminPage" class="small ms-1">
                    <a
                        v-if="confirmWin != map.id"
                        href="#"
                        class="text-success"
                        @click.prevent="confirmWin = map.id"
                    >
                        {{ isWinningBeatmap(map.id) ? 'un-set as winner' : 'set as winner' }}
                    </a>
                    <a
                        v-else
                        :class="processing ? 'opacity-50 pe-none' : 'text-success'"
                        href="#"
                        @click.prevent="toggleWinningBeatmap(map.id, $event)"
                    >
                        confirm
                    </a>
                </span>
                <!-- toggle isMomentumTeamBeatmap -->
                <span v-if="loggedInUser.group == 'admin' && isAdminPage && mission.name == 'Momentum' && isWinningBeatmap(map.id)" class="small ms-1">
                    <a
                        v-if="confirmLame != map.id"
                        href="#"
                        class="text-success opacity-50"
                        @click.prevent="confirmLame = map.id"
                    >
                        {{ map.isMomentumTeamBeatmap ? 'un-set winner as momentumTeamBeatmap' : 'set winner as momentumTeamBeatmap' }}
                    </a>
                    <a
                        v-else
                        :class="processing ? 'opacity-50 pe-none' : 'text-success'"
                        href="#"
                        @click.prevent="toggleIsMomentumTeamBeatmap(map.id, $event)"
                    >
                        confirm
                    </a>
                </span>
                <!-- mark map as invalid -->
                <span v-if="loggedInUser.group == 'admin' && isAdminPage" class="small ms-1">
                    <a
                        v-if="confirmInvalid != map.id"
                        href="#"
                        class="text-warning"
                        @click.prevent="confirmInvalid = map.id"
                    >
                        {{ isInvalidBeatmap(map.id) ? 'un-set as invalid' : 'set as invalid' }}
                    </a>
                    <a
                        v-else
                        :class="processing ? 'opacity-50 pe-none' : 'text-warning'"
                        href="#"
                        @click.prevent="toggleInvalidBeatmap(map.id, $event)"
                    >
                        confirm
                    </a>
                </span>
                <!-- publicly display as winner -->
                <span v-if="!isAdminPage && isWinningBeatmap(map.id)" class="text-success small ms-1">
                        <span v-if="mission.name == 'Momentum'">{{ map.isMomentumTeamBeatmap ? `(winner for TEAM ${map.host.momentumTeamRole?.toUpperCase()})` : `(winner as ${map.host.momentumStarterRole?.toUpperCase()})` }}</span>
                        <span v-else>(winner)</span>
                </span>
                <span v-if="!isAdminPage && isInvalidBeatmap(map.id)" class="text-danger small">
                    (invalid)
                </span>
            </li>
            <div class="text-center mt-2">
                <button
                    v-if="showFullbeatmaps"
                    class="btn btn-sm btn-primary"
                    type="button"
                    @click="showFullbeatmaps = false"
                >
                    <i class="fas fa-angle-up me-1" /> show fewer beatmaps <i class="fas fa-angle-up ms-1" />
                </button>
                <button
                    v-else-if="mission.associatedMaps && mission.associatedMaps.length >= 20"
                    class="btn btn-sm btn-primary"
                    type="button"
                    @click="showFullbeatmaps = true"
                >
                    <i class="fas fa-angle-down me-1" /> show all beatmaps <i class="fas fa-angle-down ms-1" />
                </button>
            </div>
            <div v-if="mission.status == 'open' && !isAdminPage" class="small text-secondary ms-3 mt-3">
                If you create a map for this quest, add it from the <a href="/beatmaps">Beatmaps</a> page, then return here!
                <div v-if="mission.isShowcaseMission" class="mt-2">
                    If your song doesn't exist on the Mappers' Guild yet, wait until the artist is announced to add it.
                </div>
            </div>
        </ul>

        <div v-else-if="!isAdminPage" class="small text-secondary ms-3">
            <div>
                No associated maps. If you create a map for this quest, add it on the <a href="/beatmaps">Beatmaps</a> page, then return here!
            </div>
            <div v-if="mission.isShowcaseMission" class="mt-2">
                If your song doesn't exist on the Mappers' Guild yet, wait until the artist is announced to add it.
            </div>
        </div>
    </div>
</template>


<script lang="ts">
import { defineComponent } from 'vue';
import { mapState } from 'vuex';
import { BeatmapStatus } from '@interfaces/beatmap/beatmap';
import { Mission } from '@interfaces/mission';

export default defineComponent({
    props: {
        mission: {
            type: Object as () => Mission,
            required: true,
        },
        isAdminPage: {
            type: Boolean,
            default: false,
        },
    },
    data () {
        return {
            confirmDelete: '',
            confirmWin: '',
            confirmInvalid: '',
            confirmLame: '',
            processing: false,
            showFullbeatmaps: this.isAdminPage,
        };
    },
    computed: {
        ...mapState([
            'loggedInUser',
        ]),
        partialBeatmaps () {
            return [...this.fullBeatmaps].slice(0,20);
        },
        fullBeatmaps () {
            return [...this.mission.associatedMaps].sort((a, b) => {
                if (new Date(a.createdAt) > new Date(b.createdAt)) return 1;
                if (new Date(b.createdAt) > new Date(a.createdAt)) return -1;

                return 0;
            });
        },
    },
    methods: {
        findIcon(status): string {
            if (status == BeatmapStatus.WIP) {
                return 'fa-ellipsis-h';
            } else if (status == BeatmapStatus.Done) {
                return 'fa-check';
            } else if (status == BeatmapStatus.Qualified) {
                return 'fa-check-circle';
            } else if (status == BeatmapStatus.Ranked) {
                return 'fa-check-circle';
            }

            return '';
        },
        isWinningBeatmap(beatmapId): boolean {
            const winningBeatmapIds = this.mission.winningBeatmaps.map(b => b.id);

            return winningBeatmapIds.includes(beatmapId);
        },
        isInvalidBeatmap(beatmapId): boolean {
            const invalidBeatmapIds = this.mission.invalidBeatmaps.map(b => b.id);

            return invalidBeatmapIds.includes(beatmapId);
        },
        isDimmedHostMap(index): boolean {
            if (this.mission.name == 'Momentum') return false;

            const list = this.showFullbeatmaps ? this.fullBeatmaps : this.partialBeatmaps;
            const map = list[index];
            const hostMaps = list.filter(m => m.host.id === map.host.id);
            const winningMap = hostMaps.find(m => this.isWinningBeatmap(m.id));

            if (!winningMap) return false;

            return map.id !== winningMap.id;
        },
        isRankedBeforeCreation(map): boolean {
            return !!map.rankedDate && new Date(map.rankedDate) < new Date(this.mission.createdAt);
        },
        async removeBeatmapFromMission(beatmapId, e): Promise<void> {
            this.processing = true;
            const mission = await this.$http.executePost<Mission>(`/missions/${this.mission.id}/${beatmapId}/removeBeatmapFromMission`, {}, e);

            if (!this.$http.isError(mission)) {
                this.$store.dispatch('updateToastMessages', {
                    message: `Removed beatmap from mission`,
                    type: 'info',
                });

                if (this.isAdminPage) {
                    this.$store.commit('updateAssociatedMaps', {
                        missionId: this.mission.id,
                        associatedMaps: mission.associatedMaps,
                    });
                } else {
                    this.$store.commit('missions/updateMission', mission);
                }
            }

            this.processing = false;
            this.confirmDelete = '';
        },
        async toggleWinningBeatmap(beatmapId, e): Promise<void> {
            this.processing = true;
            const winningBeatmaps = await this.$http.executePost<Mission>(`/admin/missions/${this.mission.id}/${beatmapId}/toggleWinningBeatmap`, {}, e);

            if (!this.$http.isError(winningBeatmaps)) {
                this.$store.dispatch('updateToastMessages', {
                    message: `toggled winning beatmap for mission`,
                    type: 'info',
                });
                this.$store.commit('updateWinningBeatmaps', {
                    missionId: this.mission.id,
                    winningBeatmaps,
                });
            }

            this.processing = false;
            this.confirmWin = '';
        },
        async toggleInvalidBeatmap(beatmapId, e): Promise<void> {
            this.processing = true;
            const invalidBeatmaps = await this.$http.executePost<Mission>(`/admin/missions/${this.mission.id}/${beatmapId}/toggleInvalidBeatmap`, {}, e);

            if (!this.$http.isError(invalidBeatmaps)) {
                this.$store.dispatch('updateToastMessages', {
                    message: `toggled invalid beatmap for mission`,
                    type: 'info',
                });
                this.$store.commit('updateInvalidBeatmaps', {
                    missionId: this.mission.id,
                    invalidBeatmaps,
                });
            }

            this.processing = false;
            this.confirmWin = '';
        },
        async toggleIsMomentumTeamBeatmap(beatmapId, e): Promise<void> {
            this.processing = true;
            const isMomentumTeamBeatmap = await this.$http.executePost<boolean>(`/admin/missions/${this.mission.id}/${beatmapId}/toggleIsMomentumTeamBeatmap`, { isMomentumTeamBeatmap: this.mission.associatedMaps.find(map => map.id == beatmapId)?.isMomentumTeamBeatmap }, e);

            if (!this.$http.isError(isMomentumTeamBeatmap)) {
                this.$store.dispatch('updateToastMessages', {
                    message: `toggled`,
                    type: 'info',
                });
                this.$store.commit('updateBeatmapIsMomentumTeamBeatmap', {
                    missionId: this.mission.id,
                    beatmapId,
                    isMomentumTeamBeatmap,
                });
            }

            this.processing = false;
            this.confirmLame = '';
        },
    },
});
</script>
