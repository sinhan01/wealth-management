/**
 * Lead & Referral Management Module
 * Handles lead lifecycle, referrals, and conversion to opportunities
 * Simplified MVP implementation of lead-creation-referral-blueprint.md
 */

class LeadManager {
    constructor(database) {
        this.db = database;

        // Lead Status Sets (Blueprint §6.2)
        this.PAUSE_STATUSES_AR = ['Assigned - On Hold', 'Assigned - Pending Info'];
        this.RESUME_STATUSES = ['Assigned - Working'];
        this.AMS_STATUS = 'Assigned - Meeting Scheduled';
        this.CLOSED_STATUSES = ['Closed', 'Closed - Not Converted', 'Cancelled', 'BD Cancelled'];
        this.OPEN_STATUSES = ['Assigned - Not Working', 'Assigned - Working', 'Assigned - Meeting Scheduled', 'Assigned - On Hold'];

        // Referral Status (Blueprint §6.1)
        this.REFERRAL_STATUSES = {
            OPEN: 'Open',
            ASSIGNED: 'Assigned',
            CLOSED_QUALIFIED: 'Closed-Qualified',
            CLOSED_UNQUALIFIED: 'Closed-Unqualified'
        };

        // Opportunity Stages
        this.OPPORTUNITY_STAGES = [
            '1 - Discovery',
            '2 - Meeting Scheduled',
            '3 - Transition',
            '4 - Paperwork',
            '5 - Closed Won',
            'Closed - Lost'
        ];
    }

    /**
     * Create a referral (Blueprint §7, §8)
     */
    async createReferral(referralData) {
        const referral = {
            recordType: referralData.recordType, // 'ORF_Referral', 'Advisor_Referral', 'InternalReferral'
            referralStatus: this.REFERRAL_STATUSES.OPEN,

            // Referred Person info
            accountName: referralData.accountName || null, // Person ID (auto-matched)
            referralEmail: referralData.referralEmail || null,
            referralCellPhone: referralData.referralCellPhone || null,
            referralCRDNumber: referralData.referralCRDNumber || null,

            // Referring Advisor (Advisor_Referral only)
            referringAdvisor: referralData.referringAdvisor || null,
            advisorMasterRepID: referralData.advisorMasterRepID || null,
            advisorEmail: referralData.advisorEmail || null,
            advisorPhone: referralData.advisorPhone || null,

            // ORF specific
            orfContact: referralData.orfContact || null,
            orfAccount: referralData.orfAccount || null,

            // Internal specific
            internalReferrer: referralData.internalReferrer || null,

            // Common fields
            position: referralData.position || null,
            notes: referralData.notes || null,
            leadId: null,
            opportunityId: null,
            reasonForDecline: null,

            createdDate: new Date().toISOString(),
            createdBy: referralData.createdBy || null,
            ownerId: referralData.ownerId || null
        };

        // Auto-match referred person (simplified version of Blueprint §7.1)
        if (!referral.accountName) {
            referral.accountName = await this.matchReferralToPerson(referral);
        }

        const id = await this.db.add('referrals', referral);

        // Advisor-Referral post-save enrichment (Blueprint §7.2):
        // if matched Person is a Former Advisor / Former NRP, refresh their email.
        if (referral.recordType === 'Advisor_Referral' && referral.accountName && referral.referralEmail) {
            try {
                const person = await this.db.get('personAccounts', referral.accountName);
                const formerTypes = ['Former Advisor', 'Former NRP'];
                if (person && formerTypes.includes(person.advisorType || person.type)) {
                    person.email = referral.referralEmail;
                    await this.db.update('personAccounts', person);
                }
            } catch (e) {
                console.error('Former-advisor email refresh failed:', e);
            }
        }

        return { ...referral, id };
    }

    /**
     * Return match candidates for a referral (Blueprint §7.1 ambiguity).
     * { matched: personId|null, candidates: [persons], ambiguous: bool, field }
     */
    async getReferralMatchCandidates(referralData) {
        // Internal referrals are not auto-matched (Blueprint §4.1).
        if (referralData.recordType === 'InternalReferral') {
            return { matched: null, candidates: [], ambiguous: false, field: 'accountName' };
        }
        const persons = await this.db.getAll('personAccounts');
        let candidates = [];

        if (referralData.recordType === 'ORF_Referral' && referralData.referralCRDNumber) {
            candidates = persons.filter(p => p.crd === referralData.referralCRDNumber);
        }
        if (candidates.length === 0 && referralData.referralEmail) {
            candidates = persons.filter(p => p.email && p.email.toLowerCase() === referralData.referralEmail.toLowerCase());
        }
        if (candidates.length === 0 && referralData.referralCellPhone) {
            const cleanPhone = referralData.referralCellPhone.replace(/[^0-9]/g, '');
            candidates = persons.filter(p => p.phone && p.phone.replace(/[^0-9]/g, '') === cleanPhone);
        }

        return {
            matched: candidates.length === 1 ? candidates[0].id : null,
            candidates: candidates,
            ambiguous: candidates.length > 1,
            field: 'accountName'
        };
    }

    /**
     * Simple account matching (Blueprint §7.1 simplified)
     */
    async matchReferralToPerson(referral) {
        // Internal referrals have no automatic matching (Blueprint §4.1).
        if (referral.recordType === 'InternalReferral') return null;

        const persons = await this.db.getAll('personAccounts');

        // Priority: CRD → Email → Phone
        let candidates = [];

        // Match by CRD (ORF referrals)
        if (referral.recordType === 'ORF_Referral' && referral.referralCRDNumber) {
            candidates = persons.filter(p => p.crd === referral.referralCRDNumber);
            if (candidates.length === 1) return candidates[0].id;
        }

        // Match by Email
        if (referral.referralEmail) {
            candidates = persons.filter(p => p.email && p.email.toLowerCase() === referral.referralEmail.toLowerCase());
            if (candidates.length === 1) return candidates[0].id;
        }

        // Match by Phone
        if (referral.referralCellPhone) {
            const cleanPhone = referral.referralCellPhone.replace(/[^0-9]/g, '');
            candidates = persons.filter(p => p.phone && p.phone.replace(/[^0-9]/g, '') === cleanPhone);
            if (candidates.length === 1) return candidates[0].id;
        }

        // No match or ambiguous match
        return null;
    }

    /**
     * Get all referrals
     */
    async getAllReferrals() {
        return await this.db.getAll('referrals');
    }

    /**
     * Update referral status (Blueprint §6.1)
     */
    async updateReferralStatus(referralId, newStatus, reasonForDecline = null) {
        const referral = await this.db.get('referrals', referralId);
        if (!referral) throw new Error('Referral not found');

        referral.referralStatus = newStatus;
        referral.lastModifiedDate = new Date().toISOString();

        if (newStatus === this.REFERRAL_STATUSES.CLOSED_UNQUALIFIED && reasonForDecline) {
            referral.reasonForDecline = reasonForDecline;
        }

        await this.db.update('referrals', referral);
        return referral;
    }

    /**
     * Update lead status (Blueprint §11)
     */
    async updateLeadStatus(leadId, newStatus) {
        const lead = await this.db.get('leads', leadId);
        if (!lead) throw new Error('Lead not found');

        const oldStatus = lead.leadStatus;
        lead.leadStatus = newStatus;
        lead.lastModifiedDate = new Date().toISOString();

        // Set standard Status field (Blueprint §20 - dual status)
        if (this.CLOSED_STATUSES.includes(newStatus)) {
            lead.status = 'Closed';
        } else {
            lead.status = 'Open';
        }

        await this.db.update('leads', lead);

        return { lead, oldStatus, newStatus };
    }

    /**
     * Get duplicate/open leads for the same account (Blueprint §11.4)
     */
    async getOpenLeadsForAccount(leadId) {
        const currentLead = await this.db.get('leads', leadId);
        if (!currentLead) return [];

        // Not open? No duplicates to show
        if (!this.OPEN_STATUSES.includes(currentLead.leadStatus)) {
            return [];
        }

        const allLeads = await this.db.getAll('leads');

        // Find other open leads for the same account with same type
        const duplicates = allLeads.filter(l =>
            l.id !== leadId &&
            l.relatedAccountId === currentLead.relatedAccountId &&
            l.recordType === currentLead.recordType &&
            this.OPEN_STATUSES.includes(l.leadStatus)
        );

        return duplicates;
    }

    /**
     * Convert Lead to Opportunity (Blueprint §12)
     * Simplified MVP version
     */
    async convertLead(leadId, affiliationModel = null) {
        const lead = await this.db.get('leads', leadId);
        if (!lead) throw new Error('Lead not found');

        // Validation: Lead must be open
        if (this.CLOSED_STATUSES.includes(lead.leadStatus)) {
            throw new Error('Lead is already closed');
        }

        // Get related person
        const person = await this.db.get('personAccounts', lead.relatedAccountId);
        if (!person) throw new Error('Related person not found');

        // Create Opportunity (Blueprint §12.3)
        const opportunity = {
            recordType: lead.recordType, // AR, ISAR, DISAR, IS
            stageName: '1 - Discovery', // Always starts at Discovery
            account: lead.relatedAccountId,
            name: `${person.firstName} ${person.lastName} - ${lead.recordType}`,

            // Dates
            closeDate: this.addDays(new Date(), 5), // Today + 5 days (Blueprint §12.1)
            createdDate: new Date().toISOString(),

            // Links
            leadId: lead.id,
            referralNumber: lead.recruitingReferralID || null,

            // Carried from Lead
            campaignId: lead.campaignId || null,
            campaignName: lead.campaignName || null,
            position: lead.position || null,
            integrationId: lead.integrationId || null,
            ownerId: lead.ownerId,

            // Person data
            unverifiedAUM: person.aum || null,
            estimatedGDC: person.gdc || null,

            // Type-specific fields (simplified)
            arTerritory: lead.arTerritory || null,
            isarPod: lead.isarPod || null,

            // IS hidden-lead handling (Blueprint §12.3 / §12.6)
            hideOpportunity: lead.recordType === 'IS' ? !!lead.hideLead : false,

            // Additional
            affiliationModel: affiliationModel,
            lastActivityDate: lead.lastActivityDate || null,
            lastModifiedDate: new Date().toISOString()
        };

        // Lead-source attribution (Blueprint §12.4, simplified)
        await this.resolveLeadSource(lead, opportunity);

        // Insert Opportunity
        const opportunityId = await this.db.add('opportunities', opportunity);

        // Update Lead: Mark as converted (Blueprint §12.1 step 4)
        lead.leadStatus = 'Closed';
        lead.status = 'Closed';
        lead.conversionFlag = true;
        lead.convertedDate = new Date().toISOString();
        lead.opportunityId = opportunityId;
        await this.db.update('leads', lead);

        // Roll over activities Lead → Opportunity (Blueprint §12.5).
        // Cadence-subtype tasks stay behind; IS leads clear the "who".
        await this.rolloverActivities(leadId, opportunityId, lead.recordType);

        // Cancel sibling leads (Blueprint §12.7)
        await this.cancelSiblingLeads(lead.relatedAccountId, lead.recordType, [leadId]);

        // Update referral if exists
        if (lead.recruitingReferralID) {
            try {
                const referral = await this.db.get('referrals', lead.recruitingReferralID);
                if (referral) {
                    referral.opportunityId = opportunityId;
                    referral.referralStatus = this.REFERRAL_STATUSES.CLOSED_QUALIFIED;
                    await this.db.update('referrals', referral);
                }
            } catch (e) {
                console.error('Failed to update referral:', e);
            }
        }

        return { ...opportunity, id: opportunityId };
    }

    /**
     * Cancel sibling open leads (Blueprint §12.7)
     */
    async cancelSiblingLeads(relatedAccountId, recordType, excludeLeadIds) {
        const allLeads = await this.db.getAll('leads');

        const siblings = allLeads.filter(l =>
            !excludeLeadIds.includes(l.id) &&
            l.relatedAccountId === relatedAccountId &&
            l.recordType === recordType &&
            !this.CLOSED_STATUSES.includes(l.leadStatus)
        );

        for (const sibling of siblings) {
            sibling.leadStatus = 'Cancelled';
            sibling.status = 'Closed';
            sibling.lastModifiedDate = new Date().toISOString();
            await this.db.update('leads', sibling);
        }

        return siblings.length;
    }

    /**
     * Lead-source attribution (Blueprint §12.4, simplified for browser MVP).
     * Mutates the opportunity object in place.
     */
    async resolveLeadSource(lead, opportunity) {
        const isIS = lead.recordType === 'IS';

        if (lead.primaryLeadSource) {
            opportunity.primarySource = lead.primaryLeadSource;
            if (!isIS) opportunity.primarySourceType = lead.primaryLeadSourceType || null;
        }
        if (lead.secondaryLeadSource) {
            opportunity.secondarySource = lead.secondaryLeadSource;
            if (!isIS) opportunity.secondarySourceType = lead.secondaryLeadSourceType || null;
        }

        // Derive from owner's role when primary source type is missing.
        if (!lead.primaryLeadSourceType) {
            try {
                const owner = await this.db.get('users', lead.ownerId);
                if (owner) {
                    if (!isIS) opportunity.primarySourceType = owner.role || 'Recruiter Initiated';
                    opportunity.primarySource = opportunity.primarySource || owner.name;
                }
            } catch (e) { /* best-effort */ }
        }

        // AR RD attribution: no meeting yet → Recruiter Initiated – RD Initiated.
        if (lead.recordType === 'AR' && !lead.primaryLeadSourceType) {
            const hasMeeting = await this.leadHasMeeting(lead.id);
            if (!hasMeeting) {
                opportunity.primarySourceType = 'Recruiter Initiated – RD Initiated';
            }
        }
    }

    /**
     * Roll over non-cadence activities from a lead to its new opportunity (§12.5).
     */
    async rolloverActivities(leadId, opportunityId, recordType) {
        const acts = await this.getActivitiesFor('lead', leadId);
        for (const a of acts) {
            if (a.subtype === 'Cadence') continue; // cadence tasks stay behind
            a.relatedType = 'opportunity';
            a.relatedId = opportunityId;
            a.rolledOverFromLeadId = leadId;
            if (recordType === 'IS') a.who = null; // IS clears the contact
            await this.db.update('activities', a);
        }
        return acts.length;
    }

    // ===================================================================
    // REFERRAL CONVERSION & VALIDATION (Blueprint §9, §10)
    // ===================================================================

    /**
     * Validate a referral can be converted (Blueprint §10).
     * Returns an error string, or null when conversion is allowed.
     */
    async validateReferralConversion(referralId) {
        const referral = await this.db.get('referrals', referralId);
        if (!referral) return 'Referral not found';

        const allLeads = await this.db.getAll('leads');
        const relatedLeads = allLeads.filter(l => l.recruitingReferralID === referralId);

        // Any related lead still open blocks conversion.
        const openLead = relatedLeads.find(l => !this.CLOSED_STATUSES.includes(l.leadStatus));
        if (openLead) {
            return 'Cannot convert: a related lead is still open. Close or convert the lead first.';
        }

        // Any related opportunity not Closed-Lost blocks conversion.
        const allOpps = await this.db.getAll('opportunities');
        const closedLeadIds = relatedLeads.map(l => l.id);
        const activeOpp = allOpps.find(o =>
            closedLeadIds.includes(o.leadId) && o.stageName !== 'Closed - Lost'
        );
        if (activeOpp) {
            return 'Cannot convert: a related opportunity is still active (not Closed - Lost).';
        }
        return null;
    }

    /**
     * Mark a referral as Closed-Qualified after validation (Blueprint §10).
     */
    async convertReferral(referralId) {
        const error = await this.validateReferralConversion(referralId);
        if (error) throw new Error(error);
        return await this.updateReferralStatus(referralId, this.REFERRAL_STATUSES.CLOSED_QUALIFIED);
    }

    /**
     * Assign a referral and create the ORF acceptance task (Blueprint §9).
     * Email sending is out of browser scope; the task is created in-app.
     */
    async assignReferral(referralId) {
        const referral = await this.updateReferralStatus(referralId, this.REFERRAL_STATUSES.ASSIGNED);

        if (referral.recordType === 'ORF_Referral') {
            const tomorrow = this.addDays(new Date(), 1);
            await this.createActivity({
                activityType: 'Task',
                relatedType: 'referral',
                relatedId: referralId,
                subject: 'ORF Referral Acceptance Confirmation',
                description: 'Provide referral acceptance confirmation to ORF and advise on 30 day window to setup a meeting with advisor.',
                dueDate: tomorrow,
                status: 'Open',
                ownerId: referral.ownerId
            });
        }
        return referral;
    }

    /**
     * Get all opportunities
     */
    async getAllOpportunities() {
        return await this.db.getAll('opportunities');
    }

    /**
     * Update opportunity stage
     */
    async updateOpportunityStage(opportunityId, newStage) {
        const opportunity = await this.db.get('opportunities', opportunityId);
        if (!opportunity) throw new Error('Opportunity not found');

        opportunity.stageName = newStage;
        opportunity.lastModifiedDate = new Date().toISOString();

        // If closed won/lost, update close date
        if (newStage === '5 - Closed Won' || newStage === 'Closed - Lost') {
            opportunity.closeDate = new Date().toISOString();
        }

        await this.db.update('opportunities', opportunity);
        return opportunity;
    }

    /**
     * Helper: Add days to date
     */
    addDays(date, days) {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result.toISOString();
    }

    // ===================================================================
    // ACTIVITY TRACKING (net-new; powers §12.4 meeting-check & §12.5 rollover)
    // ===================================================================

    ACTIVITY_TYPES = ['Call', 'Email', 'Meeting', 'Note', 'Task'];

    /**
     * Create an activity against a lead / referral / opportunity.
     */
    async createActivity(data) {
        const activity = {
            activityType: data.activityType,          // Call, Email, Meeting, Note, Task
            relatedType: data.relatedType || 'lead',  // lead | referral | opportunity
            relatedId: data.relatedId,
            subject: data.subject || '',
            description: data.description || '',
            activityDate: data.activityDate || new Date().toISOString(),
            dueDate: data.dueDate || null,            // Tasks only
            status: data.activityType === 'Task' ? (data.status || 'Open') : 'Completed',
            subtype: data.subtype || null,            // e.g. 'Cadence' (excluded from rollover)
            ownerId: data.ownerId || null,
            createdDate: new Date().toISOString()
        };
        const id = await this.db.add('activities', activity);

        // Maintain LastActivityDate on the related lead (Blueprint §5.2).
        if (activity.relatedType === 'lead') {
            try {
                const lead = await this.db.get('leads', activity.relatedId);
                if (lead) {
                    lead.lastActivityDate = activity.activityDate;
                    await this.db.update('leads', lead);
                }
            } catch (e) { console.error('LastActivityDate update failed:', e); }
        }
        return { ...activity, id };
    }

    /**
     * Get activities for a record, newest first.
     */
    async getActivitiesFor(relatedType, relatedId) {
        const all = await this.db.getAll('activities');
        return all
            .filter(a => a.relatedType === relatedType && a.relatedId === relatedId)
            .sort((a, b) => new Date(b.activityDate) - new Date(a.activityDate));
    }

    async updateActivity(activity) {
        activity.lastModifiedDate = new Date().toISOString();
        await this.db.update('activities', activity);
        return activity;
    }

    async completeTask(activityId) {
        const a = await this.db.get('activities', activityId);
        if (!a) throw new Error('Activity not found');
        a.status = 'Completed';
        a.completedDate = new Date().toISOString();
        await this.db.update('activities', a);
        return a;
    }

    async deleteActivity(activityId) {
        await this.db.delete('activities', activityId);
    }

    /**
     * Meeting-existence check for a lead (Blueprint §12.4 RD attribution input).
     */
    async leadHasMeeting(leadId) {
        const acts = await this.getActivitiesFor('lead', leadId);
        return acts.some(a => a.activityType === 'Meeting');
    }

    // ===================================================================
    // LEAD TEAM MEMBERS (Blueprint §11.5) — simplified
    // ===================================================================

    /**
     * Returns the owner plus any users sharing the same region as the lead's
     * owner, as a stand-in for Account Team Members (no ATM entity in browser MVP).
     */
    async getLeadTeamMembers(leadId) {
        const lead = await this.db.get('leads', leadId);
        if (!lead) return [];
        const users = await this.db.getAll('users');
        const owner = users.find(u => u.id === lead.ownerId);
        if (!owner) return [];
        const team = users.filter(u =>
            u.id === owner.id || (owner.region && u.region === owner.region)
        );
        return team.map(u => ({
            userId: u.id,
            name: u.name,
            role: u.id === owner.id ? 'Lead Owner' : (u.role || 'Team Member'),
            region: u.region
        }));
    }

    // ===================================================================
    // ACTIVE LEAD COUNTERS (Blueprint §11.6)
    // ===================================================================

    /**
     * Count open leads per account per type. Returns a map keyed by account id:
     * { [accountId]: { AR, ISAR, DISAR, IS } }.
     */
    async getActiveLeadCounts() {
        const leads = await this.db.getAll('leads');
        const counts = {};
        for (const lead of leads) {
            if (!this.OPEN_STATUSES.includes(lead.leadStatus)) continue;
            const acct = lead.relatedAccountId;
            if (!counts[acct]) counts[acct] = { AR: 0, ISAR: 0, DISAR: 0, IS: 0 };
            if (counts[acct][lead.recordType] !== undefined) {
                counts[acct][lead.recordType]++;
            }
        }
        return counts;
    }

    // ===================================================================
    // CADENCE FLAG (Blueprint §11.2) — flag/stamp only; no external engine
    // ===================================================================

    /**
     * Toggle the RemovefromCadence flag; stamp the date on false→true (§11.2).
     */
    async setRemoveFromCadence(leadId, remove) {
        const lead = await this.db.get('leads', leadId);
        if (!lead) throw new Error('Lead not found');
        const wasRemoved = !!lead.removedFromCadence;
        lead.removedFromCadence = !!remove;
        if (!wasRemoved && remove) {
            lead.dateRemovedFromCadence = new Date().toISOString();
        }
        if (!remove) {
            lead.dateRemovedFromCadence = null;
        }
        lead.lastModifiedDate = new Date().toISOString();
        await this.db.update('leads', lead);
        return lead;
    }

    /**
     * Get lead by ID
     */
    async getLead(id) {
        return await this.db.get('leads', id);
    }

    /**
     * Get opportunity by ID
     */
    async getOpportunity(id) {
        return await this.db.get('opportunities', id);
    }

    /**
     * Get referral by ID
     */
    async getReferral(id) {
        return await this.db.get('referrals', id);
    }
}
