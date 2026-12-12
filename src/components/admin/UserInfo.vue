<template>
    <modal-dialog
        :id="`editUser${currentGroup}`"
        :header-class="user ? 'bg-rank-' + user.rank : ''"
        :loaded="Boolean(user)"
    >
        <template #header>
            <user-link :user="user" />
        </template>

        <template #default>
            <div class="container">
                <h6>
                    Groups/permissions
                </h6>
                <div class="row mb-2">
                    <select v-model="group" class="form-select form-select-sm w-50 mx-2">
                        <option value="user">
                            User
                        </option>
                        <option value="admin">
                            Admin
                        </option>
                    </select>
                    <button class="btn btn-sm btn-outline-info w-25" @click="updateGroup($event)">
                        Save group
                    </button>
                </div>
                <div class="row mb-2">
                    <div class="col-sm-4">
                        <button class="btn btn-sm btn-outline-info w-100" @click="toggleIsMentorshipAdmin($event)">
                            {{ user.isMentorshipAdmin ? 'Disable' : 'Enable' }} isMentorshipAdmin
                        </button>
                    </div>
                </div>
                <div class="row mb-2">
                    <div class="col-sm-4">
                        <button class="btn btn-sm btn-outline-info w-100" @click="toggleIsTeamContestAdmin($event)">
                            {{ user.isTeamContestAdmin ? 'Disable' : 'Enable' }} isTeamContestAdmin
                        </button>
                    </div>
                </div>
                <h6 class="mt-4">
                    Rewards
                </h6>
                <div class="mb-2 small text-secondary">
                    <b>Current points:</b> {{ user.totalPoints }}
                </div>
                <div class="mb-2">
                    <button class="btn btn-sm btn-outline-info w-100" @click="calculateUserPoints($event)">
                        Calculate user points
                    </button>
                </div>
                <div class="row mb-2">
                    <input
                        v-model="queuedBadge"
                        class="form-control form-control-sm mx-2 w-50"
                        type="text"
                        autocomplete="off"
                    />
                    <button class="btn btn-sm btn-outline-info w-25" @click="updateQueuedBadge($event)">
                        Queue badge
                    </button>
                </div>
                <div class="row mb-2">
                    <input
                        v-model="badge"
                        class="form-control form-control-sm mx-2 w-50"
                        type="text"
                        autocomplete="off"
                    />
                    <button class="btn btn-sm btn-outline-info w-25" @click="updateBadge($event)">
                        Update actual badge
                    </button>
                </div>
                <div class="row mb-2">
                    <input
                        v-model="legacyPoints"
                        class="form-control form-control-sm mx-2 w-50"
                        type="number"
                        autocomplete="off"
                    />
                    <button class="btn btn-sm btn-outline-info w-25" @click="updateLegacyPoints($event)">
                        Update legacy points
                    </button>
                </div>
                <h6 class="mt-4">
                    Merch
                </h6>
                <div class="row mb-2">
                    <div class="col-sm-4">
                        <button class="btn btn-sm btn-outline-info w-100" @click="toggleHasMerchAccess($event)">
                            hasMerchAccess: {{ user.hasMerchAccess }}
                        </button>
                    </div>
                    <div class="col-sm-4">
                        <button class="btn btn-sm btn-outline-info w-100" @click="toggleHasSpecificMerchOrder($event)">
                            hasSpecificMerchOrder: {{ user.hasSpecificMerchOrder }}
                        </button>
                    </div>
                </div>

                <h6 class="mt-4">
                    Missions
                </h6>
                <div>
                    <div class="mb-2 small text-secondary">
                        <div>
                            <b>Momentum</b>
                        </div>
                        Current STARTER ROLE: <i>{{ user.momentumStarterRole || '...' }}</i>
                    </div>
                    <div class="row mb-2">
                        <div class="col-sm-4">
                            <button class="btn btn-sm btn-outline-info w-100" @click="addMomentumStarterRole($event)">
                                {{ user.momentumStarterRole ? 'Re-select' : 'Add' }} STARTER ROLE
                            </button>
                        </div>
                        <div class="col-sm-4">
                            <button class="btn btn-sm btn-outline-info w-100" @click="removeMomentumStarterRole($event)">
                                Remove STARTER ROLE
                            </button>
                        </div>
                    </div>
                    <div class="mb-2 small text-secondary">
                        Current TEAM ROLE: <i>{{ user.momentumTeamRole || '...' }}</i>
                    </div>
                    <div class="row mb-2">
                        <div class="col-sm-4">
                            <button class="btn btn-sm btn-outline-info w-100" @click="addMomentumTeamRole($event)">
                                {{ user.momentumTeamRole ? 'Re-select' : 'Add' }} TEAM ROLE
                            </button>
                        </div>
                        <div class="col-sm-4">
                            <button class="btn btn-sm btn-outline-info w-100" @click="removeMomentumTeamRole($event)">
                                Remove TEAM ROLE
                            </button>
                        </div>
                    </div>
                    <div class="mb-2 small text-secondary">
                        <b>Classified</b>
                        <table v-if="classifiedMissions.length" class="table table-sm small">
                            <thead>
                                <tr>
                                    <th scope="col">
                                        Mission
                                    </th>
                                    <th scope="col">
                                        Selected
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="mission in classifiedMissions" :key="mission.name">
                                    <td>
                                        {{ mission.name }}
                                    </td>
                                    <td>
                                        <i v-if="!mission.userSelections.length">none</i>
                                        <ul v-else class="mb-0">
                                            <li v-for="(selection, i) in mission.userSelections" :key="i">
                                                <template v-if="selection.type === 'song'">
                                                    {{ selection.artist }} - {{ selection.title }}
                                                </template>
                                                <template v-else>
                                                    {{ selection.label }}
                                                </template>
                                            </li>
                                        </ul>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
                <h6 class="mt-4">
                    Other
                </h6>
                <div class="row mb-2">
                    <input
                        v-model="discordId"
                        class="form-control form-control-sm mx-2 w-50"
                        type="text"
                        autocomplete="off"
                    />
                    <button class="btn btn-sm btn-outline-info w-25" @click="updateDiscordId($event)">
                        Save Discord ID
                    </button>
                </div>
                <div class="ms-2 mb-2">
                    <a href="#debug" data-bs-toggle="collapse" @click.prevent>
                        Debug
                        <i class="fas fa-angle-down" />
                    </a>
                </div>

                <div id="debug" class="collapse">
                    <copy-paste>
                        <pre>{{ user }}</pre>
                    </copy-paste>
                </div>
            </div>
        </template>
    </modal-dialog>
</template>

<script lang="ts">
import ModalDialog from '@components/ModalDialog.vue';
import { defineComponent } from 'vue';
import { User } from '../../../interfaces/user';
import CopyPaste from '@components/CopyPaste.vue';

export default defineComponent({
    name: 'UserInfo',
    components: {
        ModalDialog,
        CopyPaste,
    },
    props: {
        user: {
            type: Object as () => User,
            default: null,
        },
        currentGroup: {
            type: String,
            default: '',
        },
    },
    data() {
        return {
            badge: 0,
            queuedBadge: 0,
            discordId: '',
            group: '',
            coins: '',
            pin: '',
            sweater: '',
            additionalItems: '',
            legacyPoints: 0,
            classifiedMissions: [] as any[],
        };
    },
    watch: {
        user(): void {
            this.badge = this.user.badge || 0;
            this.queuedBadge = this.user.queuedBadge || 0;
            this.discordId = this.user.discordId || '';
            this.group = this.user.group || '';
            this.legacyPoints = this.user.legacyPoints || 0;
            this.loadClassifiedMissions();
        },
    },
    created() {
        if (this.user) {
            this.badge = this.user.badge || 0;
            this.queuedBadge = this.user.badge || 0;
            this.discordId = this.user.discordId || '';
            this.group = this.user.group || '';
            this.legacyPoints = this.user.legacyPoints || 0;
            this.loadClassifiedMissions();
        }
    },
    methods: {
        async updateGroup(e): Promise<void> {
            const group = await this.$http.executePost(`/admin/users/${this.user.id}/updateGroup`, { group: this.group }, e);

            if (group) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set group to ${group}`,
                    type: 'info',
                });
                this.$store.commit('updateGroup', {
                    userId: this.user.id,
                    group,
                });
            }
        },
        async updateQueuedBadge(e): Promise<void> {
            const badge = await this.$http.executePost(`/admin/users/${this.user.id}/updateQueuedBadge`, { badge: this.queuedBadge }, e);

            if (badge) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set queued badge to ${badge}`,
                    type: 'info',
                });
                this.$store.commit('updateQueuedBadge', {
                    userId: this.user.id,
                    badge,
                });
            }
        },
        async updateBadge(e): Promise<void> {
            const badge = await this.$http.executePost(`/admin/users/${this.user.id}/updateBadge`, { badge: this.badge }, e);

            if (badge) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set actual badge to ${badge}`,
                    type: 'info',
                });
                this.$store.commit('updateBadge', {
                    userId: this.user.id,
                    badge,
                });
            }
        },
        async updateLegacyPoints(e): Promise<void> {
            const legacyPoints = await this.$http.executePost(`/admin/users/${this.user.id}/updateLegacyPoints`, { legacyPoints: this.legacyPoints }, e);

            if (legacyPoints) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set legacy points to ${legacyPoints}`,
                    type: 'info',
                });
                this.$store.commit('updateLegacyPoints', {
                    userId: this.user.id,
                    legacyPoints,
                });
            }
        },
        async updateDiscordId(e): Promise<void> {
            const discordId = await this.$http.executePost(`/admin/users/${this.user.id}/updateDiscordId`, { discordId: this.discordId }, e);

            if (discordId) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set discord ID to ${discordId}`,
                    type: 'info',
                });
                this.$store.commit('updateDiscordId', {
                    userId: this.user.id,
                    discordId,
                });
            }
        },
        async calculateUserPoints(e): Promise<void> {
            const points = await this.$http.executePost(`/admin/users/${this.user.id}/calculateUserPoints`, {}, e);

            if (points) {
                this.$store.dispatch('updateToastMessages', {
                    message: `calculated points`,
                    type: 'info',
                });
            }
        },
        async toggleIsMentorshipAdmin(e): Promise<void> {
            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/toggleIsMentorshipAdmin`, { isMentorshipAdmin: !this.user.isMentorshipAdmin }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set isMentorshipAdmin ${res.isMentorshipAdmin}`,
                    type: 'info',
                });
                this.$store.commit('updateIsMentorshipAdmin', {
                    userId: this.user.id,
                    isMentorshipAdmin: res.isMentorshipAdmin,
                });
            }
        },
        async toggleIsTeamContestAdmin(e): Promise<void> {
            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/toggleIsTeamContestAdmin`, { isTeamContestAdmin: !this.user.isTeamContestAdmin }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set isTeamContestAdmin ${res.isTeamContestAdmin}`,
                    type: 'info',
                });
                this.$store.commit('updateIsTeamContestAdmin', {
                    userId: this.user.id,
                    isTeamContestAdmin: res.isTeamContestAdmin,
                });
            }
        },
        async toggleHasMerchAccess(e): Promise<void> {
            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/toggleHasMerchAccess`, { hasMerchAccess: !this.user.hasMerchAccess }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set hasMerchAccess ${res.hasMerchAccess}`,
                    type: 'info',
                });
                this.$store.commit('updateHasMerchAccess', {
                    userId: this.user.id,
                    hasMerchAccess: res.hasMerchAccess,
                });
            }
        },
        async toggleHasSpecificMerchOrder(e): Promise<void> {
            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/toggleHasSpecificMerchOrder`, { hasSpecificMerchOrder: !this.user.hasSpecificMerchOrder }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set hasSpecificMerchOrder ${res.hasSpecificMerchOrder}`,
                    type: 'info',
                });
                this.$store.commit('updateHasSpecificMerchOrder', {
                    userId: this.user.id,
                    hasSpecificMerchOrder: res.hasSpecificMerchOrder,
                });
            }
        },
        async addMomentumStarterRole(e): Promise<void> {
            const roles = ['duplicator', 'overachiever', 'explorer', 'worshipper', 'trader', 'hunter', 'necromancer', 'provider'];
            const momentumStarterRole = roles[Math.floor(Math.random() * roles.length)];

            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/updateMomentumStarterRole`, { momentumStarterRole }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set momentumStarterRole to ${res.momentumStarterRole}`,
                    type: 'info',
                });
                this.$store.commit('updateMomentumStarterRole', {
                    userId: this.user.id,
                    momentumStarterRole: res.momentumStarterRole,
                });
            }
        },
        async loadClassifiedMissions(): Promise<void> {
            const missions = await this.$http.executeGet<any[]>(`/admin/users/${this.user.id}/classifiedMissions`);

            if (!this.$http.isError(missions)) {
                this.classifiedMissions = missions;
            }
        },
        async removeMomentumStarterRole(e): Promise<void> {
            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/updateMomentumStarterRole`, { momentumStarterRole: null }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `removed momentumStarterRole`,
                    type: 'info',
                });
                this.$store.commit('updateMomentumStarterRole', {
                    userId: this.user.id,
                    momentumStarterRole: null,
                });
            }
        },
        async addMomentumTeamRole(e): Promise<void> {
            const roles = ['balance', 'locale', 'restraint', 'diversity', 'kilostella'];
            const momentumTeamRole = roles[Math.floor(Math.random() * roles.length)];

            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/updateMomentumTeamRole`, { momentumTeamRole }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `set momentumTeamRole to ${res.momentumTeamRole}`,
                    type: 'info',
                });
                this.$store.commit('updateMomentumTeamRole', {
                    userId: this.user.id,
                    momentumTeamRole: res.momentumTeamRole,
                });
            }
        },
        async removeMomentumTeamRole(e): Promise<void> {
            const res: any = await this.$http.executePost(`/admin/users/${this.user.id}/updateMomentumTeamRole`, { momentumTeamRole: null }, e);

            if (res) {
                this.$store.dispatch('updateToastMessages', {
                    message: `removed momentumTeamRole`,
                    type: 'info',
                });
                this.$store.commit('updateMomentumTeamRole', {
                    userId: this.user.id,
                    momentumTeamRole: null,
                });
            }
        },
    },
});
</script>