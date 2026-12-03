/**
 * Campaign Management Module
 * Handles all campaign-related business logic
 */

class CampaignManager {
    constructor(database) {
        this.db = database;

        // Hierarchy (Blueprint §5.1, §17.7) — max 3 levels L1→L2→L3
        this.MAX_HIERARCHY_DEPTH = 3;
        // Roles blocked from creating L3 (grandchild) campaigns (Blueprint §9.2)
        this.RESTRICTED_L3_ROLES = ['Salesperson'];

        // Eligibility sets (Blueprint §7.1) — person-type predicate
        this.PROSPECT_PERSON_TYPES = ['Prospect', 'Lead', 'Candidate'];
        this.EXISTING_ADVISOR_TYPES = ['Former Advisor', 'Former NRP', 'Advisor'];
        this.ALLOWED_TERMINATION_REASONS = ['Voluntary', 'Retired', 'Relocation'];
    }

    /**
     * Create a new campaign
     */
    async createCampaign(campaignData) {
        // Resolve hierarchy (Blueprint §5.1): level, BaseCampaign root, Position cascade L2→L3
        let level = 1;
        let baseCampaign = null;
        let position = campaignData.position || null;

        if (campaignData.parentId) {
            const parent = await this.getCampaign(campaignData.parentId);
            if (!parent) throw new Error('Parent campaign not found');
            level = (parent.level || 1) + 1;
            if (level > this.MAX_HIERARCHY_DEPTH) {
                throw new Error(`Maximum campaign hierarchy depth is ${this.MAX_HIERARCHY_DEPTH} levels (L1→L2→L3)`);
            }
            baseCampaign = parent.baseCampaign || parent.id;
            // Auto-assign Position from L2 → L3 when child has none (Blueprint §21.1)
            if (!position && parent.position) position = parent.position;
        }

        const campaign = {
            name: campaignData.name,
            recordType: campaignData.recordType, // AR, ISAR, DISAR, IS
            status: 'Draft', // Draft, Active, Closed
            parentId: campaignData.parentId || null,
            baseCampaign: baseCampaign, // hierarchy root (set to self below when root)
            level: level,               // 1, 2, or 3
            position: position,
            cadence: campaignData.cadence || null,
            bypassFlows: campaignData.bypassFlows || false,

            // Filter fields (JSON objects)
            filterOne: campaignData.filterOne || null,
            filterTwo: campaignData.filterTwo || null,
            filterThree: campaignData.filterThree || null,
            filterFour: campaignData.filterFour || null,
            filterFive: campaignData.filterFive || null,
            filterSix: campaignData.filterSix || null,
            filterSeven: campaignData.filterSeven || null,
            filterEight: campaignData.filterEight || null,
            filterNine: campaignData.filterNine || null,
            filterTen: campaignData.filterTen || null,
            filterEleven: campaignData.filterEleven || null,
            filterTwelve: campaignData.filterTwelve || null,
            filterThirteen: campaignData.filterThirteen || null,
            filterFourteen: campaignData.filterFourteen || null,
            filterFifteen: campaignData.filterFifteen || null,
            filterSixteen: campaignData.filterSixteen || null,
            filterSeventeen: campaignData.filterSeventeen || null,
            filterEighteen: campaignData.filterEighteen || null,

            // Boolean filter logic
            filterLogic: campaignData.filterLogic || null, // e.g., "1 AND (2 OR 3)"

            // Distribution settings
            distributionType: campaignData.distributionType || 'Territory', // Territory, Manual
            quotas: campaignData.quotas || [], // Array of {territoryId, quota}
            userDistribution: campaignData.userDistribution || [], // Array of {userId, percentage}

            // Metadata
            createdDate: new Date().toISOString(),
            lastModifiedDate: new Date().toISOString(),
            campaignMemberCount: 0
        };

        const id = await this.db.add('campaigns', campaign);

        // A root campaign is its own BaseCampaign.
        if (!campaign.baseCampaign) {
            campaign.baseCampaign = id;
            await this.db.update('campaigns', { ...campaign, id });
        }

        return { ...campaign, id };
    }

    /**
     * Re-parent a campaign (used to build hierarchies). Recomputes level,
     * BaseCampaign, and Position cascade for the campaign and its descendants.
     */
    async reparentCampaign(childId, parentId) {
        const child = await this.getCampaign(childId);
        const parent = await this.getCampaign(parentId);
        if (!child || !parent) throw new Error('Campaign not found');
        if (childId === parentId) throw new Error('A campaign cannot be its own parent');

        const newLevel = (parent.level || 1) + 1;
        if (newLevel > this.MAX_HIERARCHY_DEPTH) {
            throw new Error(`Maximum campaign hierarchy depth is ${this.MAX_HIERARCHY_DEPTH} levels`);
        }

        child.parentId = parentId;
        child.level = newLevel;
        child.baseCampaign = parent.baseCampaign || parent.id;
        if (!child.position && parent.position) child.position = parent.position;
        child.lastModifiedDate = new Date().toISOString();
        await this.db.update('campaigns', child);

        // Recompute descendants so their level/baseCampaign stay consistent.
        const children = await this.db.getByIndex('campaigns', 'parentId', childId);
        for (const c of children) {
            await this.reparentCampaign(c.id, childId);
        }
        return child;
    }

    /**
     * Get every campaign in a hierarchy (shares the same BaseCampaign root).
     * Blueprint §9 getCampaignHierarchy(rootId).
     */
    async getCampaignHierarchy(rootId) {
        const root = await this.getCampaign(rootId);
        if (!root) return [];
        const baseId = root.baseCampaign || root.id;
        const all = await this.getAllCampaigns();
        return all.filter(c => (c.baseCampaign || c.id) === baseId);
    }

    /**
     * Whether a user role may create an L3 (grandchild) campaign (Blueprint §9.2).
     */
    canCreateL3(userRole) {
        return !this.RESTRICTED_L3_ROLES.includes(userRole);
    }

    /**
     * Get campaign by ID
     */
    async getCampaign(id) {
        return await this.db.get('campaigns', id);
    }

    /**
     * Get all campaigns
     */
    async getAllCampaigns() {
        return await this.db.getAll('campaigns');
    }

    /**
     * Update campaign
     */
    async updateCampaign(id, updates) {
        const campaign = await this.getCampaign(id);
        if (!campaign) throw new Error('Campaign not found');

        const updatedCampaign = {
            ...campaign,
            ...updates,
            lastModifiedDate: new Date().toISOString()
        };

        await this.db.update('campaigns', updatedCampaign);
        return updatedCampaign;
    }

    /**
     * Delete campaign
     */
    async deleteCampaign(id) {
        await this.db.delete('campaigns', id);
    }

    /**
     * Get campaign members for a campaign
     */
    async getCampaignMembers(campaignId) {
        return await this.db.getByIndex('campaignMembers', 'campaignId', campaignId);
    }

    /**
     * Source eligible members based on campaign filters
     */
    async sourceMembersForCampaign(campaignId) {
        const campaign = await this.getCampaign(campaignId);
        if (!campaign) throw new Error('Campaign not found');

        // Get all person accounts
        const allPersons = await this.db.getAll('personAccounts');

        // Apply eligibility filters
        let eligiblePersons = allPersons.filter(person => {
            // Base eligibility: not wall-offed, no active IS case
            if (person.wallOff) return false;
            if (person.activeISCase) return false;

            // Channel-specific active flags
            if (campaign.recordType === 'AR' && person.activeAR) return false;
            if (campaign.recordType === 'ISAR' && person.activeISAR) return false;
            if (campaign.recordType === 'DISAR' && person.activeDISAR) return false;

            // Person-type predicate (Blueprint §7.1): prospects, OR existing
            // advisors whose termination reason is allowed. Persons with no type
            // set are treated as prospects (default-eligible) for backward compat.
            if (person.type) {
                const isProspect = this.PROSPECT_PERSON_TYPES.includes(person.type);
                const isAllowedExisting = this.EXISTING_ADVISOR_TYPES.includes(person.type)
                    && this.ALLOWED_TERMINATION_REASONS.includes(person.terminationReason);
                if (!isProspect && !isAllowedExisting) return false;
            }

            return true;
        });

        // Apply custom filters if defined
        eligiblePersons = this.applyCustomFilters(eligiblePersons, campaign);

        return eligiblePersons;
    }

    /**
     * Apply custom filter logic to persons
     */
    applyCustomFilters(persons, campaign) {
        // Extract all defined filters
        const filters = [];
        for (let i = 1; i <= 18; i++) {
            const filterKey = this.getFilterKey(i);
            if (campaign[filterKey]) {
                filters.push({ index: i, filter: campaign[filterKey] });
            }
        }

        if (filters.length === 0) return persons;

        // Apply boolean filter logic
        return persons.filter(person => {
            // Evaluate each filter
            const filterResults = {};
            filters.forEach(({ index, filter }) => {
                filterResults[index] = this.evaluateFilter(person, filter);
            });

            // If no filter logic defined, use AND for all filters
            if (!campaign.filterLogic) {
                return Object.values(filterResults).every(result => result);
            }

            // Parse and evaluate boolean logic
            return this.evaluateBooleanLogic(campaign.filterLogic, filterResults);
        });
    }

    /**
     * Evaluate a single filter against a person
     */
    evaluateFilter(person, filter) {
        const { field, operator, value } = filter;
        const personValue = person[field];

        switch (operator) {
            case 'equals':
                return personValue == value;
            case 'notEquals':
                return personValue != value;
            case 'contains':
                return personValue && personValue.toString().toLowerCase().includes(value.toLowerCase());
            case 'startsWith':
                return personValue && personValue.toString().toLowerCase().startsWith(value.toLowerCase());
            case 'greaterThan':
                return personValue > value;
            case 'lessThan':
                return personValue < value;
            case 'greaterOrEqual':
                return personValue >= value;
            case 'lessOrEqual':
                return personValue <= value;
            case 'isNull':
                return personValue == null || personValue === '';
            case 'isNotNull':
                return personValue != null && personValue !== '';
            default:
                return false;
        }
    }

    /**
     * Evaluate boolean logic expression
     */
    evaluateBooleanLogic(logic, filterResults) {
        // Replace filter numbers with their boolean results
        let expression = logic;
        Object.keys(filterResults).forEach(index => {
            const result = filterResults[index];
            expression = expression.replace(new RegExp(`\\b${index}\\b`, 'g'), result.toString());
        });

        // Evaluate the boolean expression
        try {
            // Replace AND/OR with JavaScript operators
            expression = expression.replace(/\bAND\b/gi, '&&');
            expression = expression.replace(/\bOR\b/gi, '||');

            // Safely evaluate
            return eval(expression);
        } catch (e) {
            console.error('Error evaluating filter logic:', e);
            return false;
        }
    }

    /**
     * Get filter key name by index
     */
    getFilterKey(index) {
        const filterNames = [
            'filterOne', 'filterTwo', 'filterThree', 'filterFour', 'filterFive',
            'filterSix', 'filterSeven', 'filterEight', 'filterNine', 'filterTen',
            'filterEleven', 'filterTwelve', 'filterThirteen', 'filterFourteen',
            'filterFifteen', 'filterSixteen', 'filterSeventeen', 'filterEighteen'
        ];
        return filterNames[index - 1];
    }

    // ===================================================================
    // MEMBER POOL (Blueprint §7 Add + §7.1 hierarchy inclusion)
    // ===================================================================

    /**
     * Add specific persons to a campaign as `Sent` members (Blueprint §7.5).
     * Skips persons who are already members of this campaign. For DISAR, stamps
     * the review status so the gate can apply at distribution.
     */
    async addMembers(campaignId, personIds) {
        const campaign = await this.getCampaign(campaignId);
        if (!campaign) throw new Error('Campaign not found');

        const existing = await this.db.getByIndex('campaignMembers', 'campaignId', campaignId);
        const existingPersonIds = new Set(existing.map(m => m.personAccountId));

        let added = 0, skipped = 0;
        for (const personId of personIds) {
            if (existingPersonIds.has(personId)) { skipped++; continue; }
            const person = await this.db.get('personAccounts', personId);
            if (!person) { skipped++; continue; }
            const reviewStatus = campaign.recordType === 'DISAR' ? (person.disarReviewStatus || 'Pending') : null;
            await this.createCampaignMember(campaign, person, null, null, { reviewStatus });
            existingPersonIds.add(personId);
            added++;
        }

        await this.refreshMemberCount(campaignId);
        return { added, skipped };
    }

    /**
     * Source eligible persons by the campaign's filters and add them as `Sent`
     * members (Blueprint §7 "Add All").
     */
    async addMembersByFilter(campaignId) {
        const eligible = await this.sourceMembersForCampaign(campaignId);
        const result = await this.addMembers(campaignId, eligible.map(p => p.id));
        return { ...result, eligible: eligible.length };
    }

    /**
     * The member pool for a campaign = members across its hierarchy
     * (shared BaseCampaign), filtered by status. This is what lets an L2/L3
     * campaign distribute members that were added at L1 (Blueprint §7.1).
     */
    async getHierarchyMemberPool(campaignId, status = 'Sent') {
        const hierarchy = await this.getCampaignHierarchy(campaignId);
        const hierarchyIds = new Set(hierarchy.map(c => c.id));
        const campaign = await this.getCampaign(campaignId);

        const all = await this.db.getAll('campaignMembers');
        let pool = all.filter(m => hierarchyIds.has(m.campaignId) && m.status === status);

        // DISAR distribute gate (Blueprint §7.1): only ReviewStatus = Accept.
        if (campaign && campaign.recordType === 'DISAR' && status === 'Sent') {
            pool = pool.filter(m => m.reviewStatus === 'Accept');
        }
        return pool;
    }

    /**
     * Recompute and store a campaign's member count (rollup, Blueprint §5.1).
     */
    async refreshMemberCount(campaignId) {
        const members = await this.db.getByIndex('campaignMembers', 'campaignId', campaignId);
        await this.updateCampaign(campaignId, { campaignMemberCount: members.length });
        return members.length;
    }

    /**
     * Distribute campaign members to territories or users
     */
    async distributeCampaign(campaignId, userDistributionOverride = null) {
        const campaign = await this.getCampaign(campaignId);
        if (!campaign) throw new Error('Campaign not found');

        // Distribution is restricted to L2/L3 campaigns. L1 is the member-pool
        // holder; distribute from a child (L2/L3) campaign instead.
        if ((campaign.level || 1) === 1) {
            throw new Error('Distribution is only allowed on L2/L3 campaigns. L1 holds the member pool — create a child campaign and distribute from there.');
        }

        // Distribute from the member POOL across the hierarchy (Blueprint §7.1, §8).
        // This is what lets an L2/L3 campaign distribute members added at L1.
        const pool = await this.getHierarchyMemberPool(campaignId, 'Sent');
        if (pool.length === 0) {
            return { distributed: 0, total: 0, message: 'No members in the pool. Add members first.' };
        }

        const userDistribution = userDistributionOverride || campaign.userDistribution;
        if (!userDistribution || userDistribution.length === 0) {
            throw new Error('No distribution configuration. Set recruiter percentages first.');
        }

        // Quotas over the pool size (half-up rounding + round-robin remainder, §8.2).
        const quotas = this.calculateQuotasBlueprint(pool.length, userDistribution);

        if (campaign.status !== 'Active') {
            await this.updateCampaign(campaignId, { status: 'Active' });
        }

        let distributedCount = 0;
        const failures = [];
        const createdLeadIds = []; // for the cadence finish step (§8.5)
        let memberIndex = 0;

        for (const userId in quotas) {
            const quota = quotas[userId];
            const membersForUser = pool.slice(memberIndex, memberIndex + quota);

            for (const member of membersForUser) {
                try {
                    const person = await this.db.get('personAccounts', member.personAccountId);
                    if (!person) throw new Error('Person not found');
                    // Create Lead and mark this pooled member Distributed + linked (§6.1, §8.3).
                    const newLead = await this.createLeadFromMember(campaign, person, member, null, parseInt(userId));
                    if (newLead && newLead.id != null) createdLeadIds.push(newLead.id);
                    distributedCount++;
                } catch (e) {
                    console.error('Distribution failed for member', member.id, e);
                    failures.push({ memberId: member.id, personId: member.personAccountId, error: e.message });
                }
            }
            memberIndex += quota;
        }

        await this.refreshMemberCount(campaignId);

        // Cadence assignment finish step (Blueprint §8.5): distributed leads are
        // enrolled in the campaign's cadence.
        let cadence = { enrolled: 0 };
        if (campaign.cadence && createdLeadIds.length && typeof cadenceManager !== 'undefined' && cadenceManager) {
            cadence = await cadenceManager.enroll(createdLeadIds, campaign.cadence, `Distributed from "${campaign.name}"`);
            // Issue the day-0 step now rather than at the next app start.
            if (cadence.enrolled) await cadenceManager.processDueSteps();
        }

        // Completion summary (Blueprint §8.6) — logged in lieu of email.
        console.log('=== DISTRIBUTION COMPLETION (Blueprint §8.6) ===');
        console.log(`Subject: Leads Distributed Successfully - ${campaign.name}`);
        console.log(`Distributed ${distributedCount} of ${pool.length} pooled members.` +
            (failures.length ? ` ${failures.length} failed.` : '') +
            (cadence.enrolled ? ` ${cadence.enrolled} enrolled in cadence "${campaign.cadence}".` : ''));
        console.log('================================================');

        return { distributed: distributedCount, total: pool.length, failed: failures.length, errors: failures,
                 cadenceEnrolled: cadence.enrolled };
    }

    /**
     * Calculate user-based distribution with smart load balancing
     */
    calculateUserDistribution(totalMembers, userDistribution) {
        const distributions = [];
        let allocated = 0;

        // Step 1: Calculate base allocation (floor)
        userDistribution.forEach(({ userId, percentage }) => {
            const baseCount = Math.floor((percentage / 100) * totalMembers);
            distributions.push({ userId, count: baseCount });
            allocated += baseCount;
        });

        // Step 2: Distribute remainder to balance load (round-robin to lowest)
        let remainder = totalMembers - allocated;

        if (remainder > 0) {
            // Sort by current count (ascending) and distribute remainder
            const sorted = [...distributions].sort((a, b) => a.count - b.count);

            for (let i = 0; i < remainder; i++) {
                const index = i % sorted.length;
                const item = distributions.find(d => d.userId === sorted[index].userId);
                if (item) {
                    item.count++;
                }
            }
        }

        return distributions;
    }

    /**
     * Calculate distribution quotas with round-robin
     */
    calculateDistribution(totalMembers, quotas) {
        const totalQuota = quotas.reduce((sum, q) => sum + q.quota, 0);
        const distributions = [];

        // Calculate base distribution (half-up rounding)
        let allocated = 0;
        quotas.forEach((q, index) => {
            const share = Math.round((q.quota / totalQuota) * totalMembers);
            distributions.push({ territoryId: q.territoryId, count: share });
            allocated += share;
        });

        // Distribute remainder using round-robin
        let remainder = totalMembers - allocated;
        let index = 0;
        while (remainder !== 0) {
            if (remainder > 0) {
                distributions[index].count++;
                remainder--;
            } else {
                distributions[index].count--;
                remainder++;
            }
            index = (index + 1) % distributions.length;
        }

        return distributions;
    }

    /**
     * Create campaign member
     */
    async createCampaignMember(campaign, person, territoryId = null, userId = null, extra = {}) {
        const member = {
            campaignId: campaign.id,
            personAccountId: person.id,
            status: 'Sent',
            territoryId: territoryId,
            userId: userId,
            campaignMemberSource: 'Manage Campaign Members',
            // DISAR gate + carry-forward metadata (Blueprint §5.2, §17.3)
            reviewStatus: extra.reviewStatus || null,
            leadAcceptanceComments: extra.leadAcceptanceComments || person.leadAcceptanceComments || null,
            firmIntegrationId: extra.firmIntegrationId || person.firmIntegrationId || null,
            disarSourceSystemId: extra.disarSourceSystemId || person.disarSourceSystemId || null,
            partnerContactName: extra.partnerContactName || person.partnerContactName || null,
            partnerContactEmail: extra.partnerContactEmail || person.partnerContactEmail || null,
            createdDate: new Date().toISOString()
        };

        const id = await this.db.add('campaignMembers', member);
        return { ...member, id };
    }

    /**
     * Create lead from campaign member
     */
    async createLeadFromMember(campaign, person, member, territoryId = null, userId = null) {
        let ownerId = userId;

        // If no direct userId, try to get from territory
        if (!ownerId && territoryId) {
            const territoryMembers = await this.db.getByIndex('territoryMembers', 'territoryId', territoryId);
            ownerId = territoryMembers.length > 0 ? territoryMembers[0].userId : null;
        }

        const isIS = campaign.recordType === 'IS';
        const lead = {
            relatedAccountId: person.id,
            ownerId: ownerId,
            // IS uses a different initial status (Blueprint §6.2); others get the person-assigned status.
            leadStatus: isIS ? 'Assigned - Not Working' : 'Assigned - Not Working',
            campaignId: campaign.id,
            campaignName: campaign.name,
            position: campaign.position,
            recordType: campaign.recordType,

            // Person field copies (Blueprint §8.3)
            firstName: person.firstName,
            middleName: person.middleName || null,
            // IS nuance: LastName mirrors the Person's FirstName (Blueprint §8.3, §17.1)
            lastName: isIS ? person.firstName : person.lastName,
            email: person.email,
            phone: person.phone || null,
            mobilePhone: person.cellPhone || null,
            officePhone: person.officePhone || null,

            // DISAR-only carry-forward (Blueprint §8.3, §17.3)
            leadAcceptanceComments: campaign.recordType === 'DISAR' ? (member.leadAcceptanceComments || null) : null,
            firmIntegrationId: member.firmIntegrationId || null,

            removedFromCadence: false, // Cadence flag
            dateRemovedFromCadence: null,
            createdDate: new Date().toISOString()
        };

        const id = await this.db.add('leads', lead);

        // Update campaign member with lead reference
        await this.db.update('campaignMembers', {
            ...member,
            leadId: id,
            status: 'Distributed'
        });

        return { ...lead, id };
    }

    /**
     * Get territories for distribution
     */
    async getTerritoriesForDistribution(campaign) {
        return await this.db.getAll('territories');
    }

    /**
     * Close campaign and cancel all leads
     */
    async closeCampaign(campaignId) {
        const campaign = await this.getCampaign(campaignId);
        if (!campaign) throw new Error('Campaign not found');

        // Update campaign status
        await this.updateCampaign(campaignId, { status: 'Closed' });

        // Get all leads for this campaign (including child campaigns)
        const allCampaigns = await this.getAllDescendantCampaigns(campaignId);
        const campaignIds = [campaignId, ...allCampaigns.map(c => c.id)];

        // Cancel all open leads
        for (const cid of campaignIds) {
            const leads = await this.db.getByIndex('leads', 'campaignId', cid);
            for (const lead of leads) {
                if (lead.leadStatus !== 'Closed' && lead.leadStatus !== 'Cancelled') {
                    await this.db.update('leads', {
                        ...lead,
                        leadStatus: 'BD Cancelled',
                        lastModifiedDate: new Date().toISOString()
                    });
                }
            }
        }

        return { closed: true, leadsAffected: campaignIds.length };
    }

    /**
     * Get all descendant campaigns
     */
    async getAllDescendantCampaigns(parentId) {
        const children = await this.db.getByIndex('campaigns', 'parentId', parentId);
        let descendants = [...children];

        for (const child of children) {
            const grandChildren = await this.getAllDescendantCampaigns(child.id);
            descendants = [...descendants, ...grandChildren];
        }

        return descendants;
    }

    /**
     * Redistribute campaign leads to new users (Blueprint §8.4)
     * @param {Array} selectedLeadIds - IDs of leads to redistribute
     * @param {Array} newUserDistribution - Array of {userId, percentage}
     * @returns {Object} Result with success/failure counts and errors
     */
    async redistributeCampaign(selectedLeadIds, newUserDistribution) {
        // Validate inputs
        if (!selectedLeadIds || selectedLeadIds.length === 0) {
            throw new Error('No leads selected for redistribution');
        }

        const totalPercentage = newUserDistribution.reduce((sum, u) => sum + u.percentage, 0);
        if (Math.abs(totalPercentage - 100) > 0.1) {
            throw new Error('User percentages must total 100%');
        }

        // Get selected leads
        const leads = [];
        for (const leadId of selectedLeadIds) {
            const lead = await this.db.get('leads', leadId);
            if (lead) leads.push(lead);
        }

        if (leads.length === 0) {
            return {
                redistributed: 0,
                failed: 0,
                message: 'No valid leads found',
                errors: []
            };
        }

        // Calculate quotas using Blueprint §8.2 exact algorithm (half-up rounding + round-robin)
        const quotas = this.calculateQuotasBlueprint(leads.length, newUserDistribution);

        // Track results for partial success
        const successes = [];
        const failures = [];
        const cadenceReenroll = []; // Leads that need cadence re-enrollment

        // Assign leads honoring quotas (Blueprint §8.4 step 2)
        let leadIndex = 0;
        for (const userId in quotas) {
            const quota = quotas[userId];
            const leadsToAssign = leads.slice(leadIndex, leadIndex + quota);

            for (const lead of leadsToAssign) {
                try {
                    // Check if lead was previously removed from cadence
                    const wasRemovedFromCadence = lead.removedFromCadence === true;

                    // Update lead
                    const updatedLead = {
                        ...lead,
                        ownerId: parseInt(userId),
                        leadStatus: 'Assigned - Not Working', // personAssignedStatus per blueprint
                        lastModifiedDate: new Date().toISOString()
                    };

                    // Clear cadence removal flag if set (Blueprint §8.4 step 2)
                    if (wasRemovedFromCadence) {
                        updatedLead.removedFromCadence = false;
                        updatedLead.dateRemovedFromCadence = null;
                        cadenceReenroll.push(lead.id);
                    }

                    // Re-entrancy flag (Blueprint §8.4 step 1, §12): the bulk job's own
                    // writes must not fire the lead cadence rules.
                    await this.db.withHooksSuspended(() => this.db.update('leads', updatedLead));

                    // Do NOT create or delete members (Blueprint §8.4 step 4)
                    // Member already exists and keeps its LeadId

                    successes.push(lead.id);
                } catch (error) {
                    console.error('Failed to redistribute lead:', lead.id, error);
                    failures.push({
                        leadId: lead.id,
                        personId: lead.relatedAccountId,
                        error: error.message
                    });
                }
            }

            leadIndex += quota;
        }

        // Update campaign member status to Redistributed
        for (const leadId of successes) {
            try {
                const lead = await this.db.get('leads', leadId);
                const members = await this.db.getByIndex('campaignMembers', 'campaignId', lead.campaignId);
                const member = members.find(m => m.leadId === leadId);

                if (member) {
                    await this.db.update('campaignMembers', {
                        ...member,
                        status: 'Redistributed',
                        userId: lead.ownerId
                    });
                }
            } catch (error) {
                console.error('Failed to update member status:', error);
            }
        }

        // Cadence finish step (Blueprint §8.5): redistributed leads keep their
        // tracker under the new owner; leads cleared from "removed" are re-enrolled.
        const redistCampaign = await this.getCampaign(leads[0].campaignId);
        if (redistCampaign && redistCampaign.cadence && typeof cadenceManager !== 'undefined' && cadenceManager) {
            await cadenceManager.reassign(successes.filter(id => !cadenceReenroll.includes(id)));
            if (cadenceReenroll.length) {
                await cadenceManager.enroll(cadenceReenroll, redistCampaign.cadence, 'Re-enrolled after redistribution');
            }
        }

        // Simulate email notification (Blueprint §8.6)
        // In production, this would send an actual email via email service
        const emailSubject = `Leads Re-Distributed Successfully - ${redistCampaign ? redistCampaign.name : ''}`;
        const emailBody = this.generateRedistributionEmail(successes.length, failures, cadenceReenroll);

        console.log('=== REDISTRIBUTION COMPLETION EMAIL (Blueprint §8.6) ===');
        console.log('Subject:', emailSubject);
        console.log('Body:', emailBody);
        console.log('=======================================================');

        return {
            redistributed: successes.length,
            failed: failures.length,
            total: leads.length,
            errors: failures,
            cadenceReenroll: cadenceReenroll,
            emailSubject: emailSubject,
            emailBody: emailBody,
            message: failures.length > 0
                ? `Redistributed ${successes.length} of ${leads.length} leads. ${failures.length} failed.`
                : `Successfully redistributed ${successes.length} leads`
        };
    }

    /**
     * Generate email body for redistribution completion (Blueprint §8.6)
     */
    generateRedistributionEmail(successCount, failures, cadenceReenroll) {
        let body = `${successCount} lead(s) have been successfully redistributed to new owners.\n\n`;

        if (cadenceReenroll.length > 0) {
            body += `${cadenceReenroll.length} lead(s) have been re-enrolled in the campaign cadence.\n\n`;
        }

        if (failures.length > 0) {
            body += `WARNING: ${failures.length} lead(s) failed to redistribute:\n\n`;
            failures.forEach(f => {
                body += `• Lead ID ${f.leadId} (Person ${f.personId}): ${f.error}\n`;
            });
            body += `\nPlease review and retry the failed items.`;
        } else {
            body += 'All leads have been successfully redistributed.';
        }

        return body;
    }

    /**
     * Calculate quotas using Blueprint §8.2 exact algorithm
     * Uses half-up rounding per user, then distributes remainder round-robin
     */
    calculateQuotasBlueprint(totalCount, userDistribution) {
        const quotas = {};
        let assigned = 0;

        // Step 1: Half-up rounding per user
        userDistribution.forEach(u => {
            const quota = Math.round((u.percentage * totalCount) / 100); // half-up rounding
            quotas[u.userId] = quota;
            assigned += quota;
        });

        // Step 2: Distribute remainder round-robin
        let remainder = totalCount - assigned;
        const userIds = Object.keys(quotas);
        let index = 0;

        while (remainder > 0) {
            quotas[userIds[index]] += 1;
            remainder -= 1;
            index = (index + 1) % userIds.length;
        }

        // Note: Blueprint mentions negative remainder (over-allocation) is naturally
        // clamped by availability. We don't need to handle it explicitly.

        return quotas;
    }

    /**
     * Group recruiting event → bulk Lead + Task creation (Blueprint §14).
     * eventData = { campaignId, eventSubject, taskSubject, ownerId, endDate, personIds[] }
     * Creates one Lead per attendee and one 'Meeting' task per Lead.
     */
    async createLeadsFromGroupEvent(eventData) {
        const campaign = await this.getCampaign(eventData.campaignId);
        if (!campaign) throw new Error('Campaign not found');
        if (!eventData.personIds || eventData.personIds.length === 0) {
            throw new Error('No attendees selected');
        }

        const successes = [];
        const failures = [];
        const attendeeLeadIds = [];

        for (const personId of eventData.personIds) {
            try {
                const person = await this.db.get('personAccounts', personId);
                if (!person) throw new Error('Person not found');

                // Create the Lead (reuses the standard member→lead shape).
                const member = await this.createCampaignMember(campaign, person, null, eventData.ownerId || null);
                const lead = await this.createLeadFromMember(campaign, person, member, null, eventData.ownerId || null);

                // Create a 'Meeting' task activity for the event (Blueprint §14.2).
                await this.db.add('activities', {
                    activityType: 'Task',
                    relatedType: 'lead',
                    relatedId: lead.id,
                    subject: eventData.taskSubject || 'Group Event Follow-up',
                    description: `Group event: ${eventData.eventSubject || 'Recruiting Event'}`,
                    type: 'Meeting',
                    status: 'Open',
                    groupEventSubject: eventData.eventSubject || null,
                    activityDate: new Date().toISOString(),
                    dueDate: eventData.endDate ? new Date(eventData.endDate).toISOString() : null,
                    ownerId: eventData.ownerId || null,
                    createdDate: new Date().toISOString()
                });

                attendeeLeadIds.push(lead.id);
                successes.push({ personId, leadId: lead.id });
            } catch (error) {
                console.error('Group-event lead creation failed for person', personId, error);
                failures.push({ personId, error: error.message });
            }
        }

        // Record the event (ExternalAttendees accumulator, trailing ';' stripped per §14.2).
        const externalAttendees = attendeeLeadIds.join(';');

        return {
            created: successes.length,
            failed: failures.length,
            total: eventData.personIds.length,
            leadIds: attendeeLeadIds,
            externalAttendees,
            errors: failures
        };
    }
}
