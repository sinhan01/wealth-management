/**
 * Opportunity Management Module
 * Full implementation per opportunity-management-blueprint.md
 * Handles opportunity lifecycle, stage gates, due diligence, and group opportunities
 */

class OpportunityManager {
    constructor(database) {
        this.db = database;

        // Opportunity Stages (Blueprint §6.1)
        this.STAGES = [
            '1 - Discovery',
            '2 - Solutioning',
            '3 - Closing',
            '4 - Committed',
            'Closed - Joined',
            'Closed - Lost'
        ];

        this.OPEN_STAGES = ['1 - Discovery', '2 - Solutioning', '3 - Closing', '4 - Committed'];
        this.CLOSED_STAGES = ['Closed - Joined', 'Closed - Lost'];

        // Record Types (Blueprint §4.1)
        this.RECORD_TYPES = ['AR', 'ISAR', 'DISAR', 'IS', 'AR Group'];

        // Affiliation Model Groups for Healthy Pipeline (Blueprint §12)
        this.AFFILIATION_GROUPS = {
            A: ['Core', 'RIA', 'Bank/CU Tuck-Ins'],
            B: ['Advisor Networks', 'Enterprise', 'External L&S'],
            C: ['Strategic Wealth', 'Legacy Brokerage Model', 'Partner Firm Model']
        };

        // Healthy Pipeline Thresholds (days per stage) - Blueprint §12
        this.HEALTHY_THRESHOLDS = {
            '1 - Discovery': 90,
            '2 - Solutioning': 60,
            '3 - Closing': 45,
            '4 - Committed': 30,
            'any': 120 // Default for group C
        };

        // Due Diligence Catalog (Blueprint §14.8)
        this.DD_CATALOG = [
            'Advisor Solutions', 'Advisory Platforms', 'Conversion & Integration',
            'Growth', 'High Net Worth', 'Insurance & Annuities', 'Liquidity & Capital',
            'Marketing & Branding', 'Other SME', 'Outside Counsel meetings',
            'AUM Verification', 'HOV', 'Product Mapping', 'Proforma Sent',
            'Real Estate Review', 'Tech Demo', 'Transition Call'
        ];
    }

    // ===================================================================
    // OPPORTUNITY CREATION (Blueprint §4.2, §7)
    // ===================================================================

    /**
     * Create opportunity directly (Path B - Direct/Manual)
     * Handles auto-linking to leads per §7
     */
    async createOpportunity(opportunityData) {
        if (!opportunityData.accountId) {
            throw new Error('Account ID is required to create an opportunity');
        }

        const person = await this.db.get('personAccounts', opportunityData.accountId);
        if (!person) throw new Error('Account not found');

        // Build opportunity record
        const opportunity = {
            recordType: opportunityData.recordType,
            stageName: opportunityData.stageName || '1 - Discovery',
            account: opportunityData.accountId,
            name: opportunityData.name || `${person.firstName} ${person.lastName} - ${opportunityData.recordType}`,

            // Dates
            closeDate: opportunityData.closeDate || this.addDays(new Date(), 30),
            createdDate: new Date().toISOString(),
            stageChangeDate: new Date().toISOString(),

            // Core fields
            ownerId: opportunityData.ownerId,
            leadId: null, // May be populated by auto-linking

            // Group opportunity fields
            parentGroupOpportunity: opportunityData.parentGroupOpportunity || null,
            primaryOpportunity: opportunityData.primaryOpportunity || false,
            numberOfAdvisors: opportunityData.recordType === 'AR Group' ? 0 : null,

            // Attribution
            primaryLeadSource: null,
            primaryLeadSourceType: null,
            secondaryLeadSource: null,
            secondaryLeadSourceType: null,

            // Territory
            arTerritory: opportunityData.arTerritory || null,
            arDivision: opportunityData.arDivision || null,
            disarPod: opportunityData.disarPod || null,
            isarPod: opportunityData.isarPod || null,

            // Financial
            unverifiedAUM: person.aum || null,
            estimatedGDC: person.gdc || null,
            approvedExpectedAUM: null,
            verifiedEligibleAUM: null,
            approvedGDC: null,

            // Firm info
            currentFirm: person.firmName || null,
            currentFirmType: person.firmType || null,

            // TAT fields
            hireDate: null,
            targetTATDate: null,
            iTATDate: null,
            iTATConfidenceRating: null,

            // Stage gate required fields
            affiliationModel: opportunityData.affiliationModel || null,
            affiliationModelDetails: null,
            attestation: null,
            kitReceivedDate: null,
            offerLetterSent: false,
            signedOfferLetterReceived: false,
            committedToJoin: false,
            taWaived: false,

            // Pipeline health
            healthyPipeline: true,

            // ORF/Referral
            orfContact: null,
            orfAccount: null,
            referralNumber: null,

            // Closed-lost metadata
            closedLostNotes: null,
            lossReasons: null,
            lostTo: null,
            closedLostOutcome: null,
            isClosedByGroup: false,

            // Flags
            wallOffTriggered: false,
            updatedByFlow: false,

            // Recruiting intelligence
            hurdleNotes: null,
            hurdlesForMove: null,
            startingReasonForMove: null,
            reasonsForMoveNotes: null,
            nextActionSteps: null,

            lastActivityDate: null,
            lastModifiedDate: new Date().toISOString()
        };

        // Auto-link lead for AR/AR Group on Prospect accounts (Blueprint §7.1)
        if (['AR', 'AR Group'].includes(opportunityData.recordType) && person.type === 'Prospect') {
            const linkedLead = await this.autoLinkLead(opportunity, person);
            if (linkedLead) {
                opportunity.leadId = linkedLead.id;
                opportunity.primaryLeadSource = linkedLead.primaryLeadSource;
                opportunity.primaryLeadSourceType = linkedLead.primaryLeadSourceType;
                opportunity.secondaryLeadSource = linkedLead.secondaryLeadSource;
                opportunity.secondaryLeadSourceType = linkedLead.secondaryLeadSourceType;
                opportunity.arTerritory = linkedLead.arTerritory || opportunity.arTerritory;
                opportunity.referralNumber = linkedLead.recruitingReferralID || null;
            }
        }

        const id = await this.db.add('opportunities', opportunity);
        opportunity.id = id;

        // After-insert effects (Blueprint §7.2)
        if (opportunity.leadId) {
            await this.applyLeadEffectsAfterInsert(opportunity);
        }

        return opportunity;
    }

    /**
     * Auto-link the best lead for a new opportunity (Blueprint §7.1)
     */
    async autoLinkLead(opportunity, person) {
        const allLeads = await this.db.getAll('leads');

        // Find AR leads for this account that haven't been converted
        const candidates = allLeads.filter(l =>
            l.relatedAccountId === person.id &&
            l.recordType === 'AR' &&
            !l.conversionFlag
        );

        if (candidates.length === 0) return null;

        // Priority buckets: Holding > Meeting Scheduled > Working > Other
        const buckets = {
            'Holding': [],
            'Assigned - Meeting Scheduled': [],
            'Assigned - Working': [],
            'Other': []
        };

        for (const lead of candidates) {
            if (lead.leadStatus === 'Assigned - On Hold' || lead.leadStatus === 'Holding') {
                buckets['Holding'].push(lead);
            } else if (lead.leadStatus === 'Assigned - Meeting Scheduled') {
                buckets['Assigned - Meeting Scheduled'].push(lead);
            } else if (lead.leadStatus === 'Assigned - Working') {
                buckets['Assigned - Working'].push(lead);
            } else {
                buckets['Other'].push(lead);
            }
        }

        // Sort each bucket by lastModified descending
        const sortByRecent = (a, b) => new Date(b.lastModifiedDate || b.createdDate) - new Date(a.lastModifiedDate || a.createdDate);

        for (const priority of ['Holding', 'Assigned - Meeting Scheduled', 'Assigned - Working', 'Other']) {
            buckets[priority].sort(sortByRecent);
            if (buckets[priority].length > 0) {
                return buckets[priority][0]; // Winner is first in highest non-empty bucket
            }
        }

        return null;
    }

    /**
     * Apply effects after opportunity insert with linked lead (Blueprint §7.2)
     */
    async applyLeadEffectsAfterInsert(opportunity) {
        // 1. Close the winner lead
        const lead = await this.db.get('leads', opportunity.leadId);
        if (lead) {
            lead.leadStatus = 'Closed';
            lead.status = 'Closed';
            lead.conversionFlag = true;
            lead.opportunityId = opportunity.id;
            lead.updatedByFlow = true;
            await this.db.update('leads', lead);

            // 2. Cancel loser leads
            const allLeads = await this.db.getAll('leads');
            const losers = allLeads.filter(l =>
                l.id !== lead.id &&
                l.relatedAccountId === lead.relatedAccountId &&
                l.recordType === 'AR' &&
                !l.conversionFlag
            );

            for (const loser of losers) {
                loser.leadStatus = 'Cancelled';
                loser.status = 'Closed';
                loser.updatedByFlow = true;
                await this.db.update('leads', loser);
            }

            // 3. Roll over activities (simplified)
            await this.rolloverActivities(lead.id, opportunity.id);
        }
    }

    /**
     * Roll over activities from lead to opportunity
     */
    async rolloverActivities(leadId, opportunityId) {
        try {
            const activities = await this.db.getByIndex('activities', 'relatedId', leadId);
            for (const activity of activities) {
                if (activity.relatedType === 'lead' && activity.subtype !== 'Cadence') {
                    activity.relatedType = 'opportunity';
                    activity.relatedId = opportunityId;
                    activity.rolledOverFromLeadId = leadId;
                    await this.db.update('activities', activity);
                }
            }
        } catch (e) {
            console.error('Activity rollover failed:', e);
        }
    }

    // ===================================================================
    // OPPORTUNITY RETRIEVAL
    // ===================================================================

    async getOpportunity(id) {
        return await this.db.get('opportunities', id);
    }

    async getAllOpportunities() {
        return await this.db.getAll('opportunities');
    }

    async getOpportunitiesByAccount(accountId) {
        return await this.db.getByIndex('opportunities', 'account', accountId);
    }

    async getOpportunitiesByStage(stageName) {
        return await this.db.getByIndex('opportunities', 'stageName', stageName);
    }

    async getChildOpportunities(groupOpportunityId) {
        const all = await this.db.getAll('opportunities');
        return all.filter(o => o.parentGroupOpportunity === groupOpportunityId);
    }

    async getAccount(accountId) {
        return await this.db.get('personAccounts', accountId);
    }

    // ===================================================================
    // STAGE MANAGEMENT (Blueprint §6, §8)
    // ===================================================================

    /**
     * Update opportunity stage with gate validation (Blueprint §14)
     */
    async updateStage(opportunityId, newStage, options = {}) {
        const opportunity = await this.db.get('opportunities', opportunityId);
        if (!opportunity) throw new Error('Opportunity not found');

        const oldStage = opportunity.stageName;

        // Skip gate validation if updatedByFlow is true (system-driven changes)
        if (!opportunity.updatedByFlow) {
            // Validate stage gate
            const gateResult = await this.evaluateStageGate(opportunity, newStage);
            if (!gateResult.passed) {
                throw new Error(gateResult.message);
            }
        }

        // Update stage
        opportunity.stageName = newStage;
        opportunity.stageChangeDate = new Date().toISOString();
        opportunity.lastModifiedDate = new Date().toISOString();

        // Close date maintenance (Blueprint §8.1)
        await this.maintainCloseDate(opportunity, newStage, oldStage);

        // Handle closed stages
        if (newStage === 'Closed - Lost' && options.lossDetails) {
            opportunity.closedLostNotes = options.lossDetails.notes || null;
            opportunity.lossReasons = options.lossDetails.reasons || null;
            opportunity.lostTo = options.lossDetails.lostTo || null;
            opportunity.closedLostOutcome = options.lossDetails.outcome || null;
        }

        await this.db.update('opportunities', opportunity);

        // Post-update effects
        if (newStage === 'Closed - Lost') {
            await this.handleClosedLost(opportunity);
        } else if (newStage === 'Closed - Joined') {
            await this.handleClosedJoined(opportunity);
        }

        // Group cascade for closed-lost (Blueprint §9.5)
        if (opportunity.recordType === 'AR Group' && newStage === 'Closed - Lost') {
            await this.cascadeGroupClosedLost(opportunity);
        }

        return opportunity;
    }

    /**
     * Maintain close date based on stage (Blueprint §8.1)
     */
    async maintainCloseDate(opportunity, newStage, oldStage) {
        // Only AR/ISAR/DISAR
        if (!['AR', 'ISAR', 'DISAR'].includes(opportunity.recordType)) return;

        if (newStage === 'Closed - Joined') {
            if (opportunity.hireDate) {
                opportunity.closeDate = opportunity.hireDate;
            }
        } else if (newStage === 'Closed - Lost') {
            opportunity.closeDate = new Date().toISOString().split('T')[0];
        } else if (this.OPEN_STAGES.includes(newStage)) {
            // Open stage: use TargetTATDate or iTATDate
            if (opportunity.targetTATDate) {
                opportunity.closeDate = opportunity.targetTATDate;
            } else if (opportunity.iTATDate) {
                opportunity.closeDate = opportunity.iTATDate;
            }
        }
    }

    /**
     * Handle Closed-Lost effects (Blueprint §8.5)
     */
    async handleClosedLost(opportunity) {
        // Resume cadence for sibling leads (AR/DISAR only)
        if (['AR', 'DISAR'].includes(opportunity.recordType) && opportunity.leadId) {
            // In a full implementation, this would call the cadence service
            console.log('Would resume cadence for sibling leads of account:', opportunity.account);
        }
    }

    /**
     * Handle Closed-Joined effects
     */
    async handleClosedJoined(opportunity) {
        // Update person account flags
        try {
            if (!opportunity.account) {
                console.warn('Opportunity missing account reference:', opportunity.id);
                return;
            }

            const person = await this.db.get('personAccounts', opportunity.account);
            if (person) {
                if (opportunity.recordType === 'AR') person.activeAR = false;
                if (opportunity.recordType === 'ISAR') person.activeISAR = false;
                if (opportunity.recordType === 'DISAR') person.activeDISAR = false;
                await this.db.update('personAccounts', person);
            }
        } catch (e) {
            console.error('Failed to update person account flags:', e);
        }
    }

    // ===================================================================
    // STAGE GATE VALIDATION (Blueprint §14)
    // ===================================================================

    /**
     * Evaluate stage gate - cumulative requirements (Blueprint §14.1-14.5)
     */
    async evaluateStageGate(opportunity, targetStage) {
        // Skip for Discovery target
        if (targetStage === '1 - Discovery') {
            return { passed: true, message: null };
        }

        // Skip for Closed-Lost
        if (targetStage === 'Closed - Lost') {
            return { passed: true, message: null };
        }

        const recordType = opportunity.recordType;
        const errors = [];

        // Discovery exit (required for stages beyond Discovery)
        if (targetStage !== '1 - Discovery') {
            const discoveryResult = await this.validateDiscoveryExit(opportunity);
            if (!discoveryResult.passed) {
                errors.push(discoveryResult.message);
            }
        }

        // Solutioning exit (required for stages beyond Solutioning)
        if (!['1 - Discovery', '2 - Solutioning'].includes(targetStage)) {
            const solutioningResult = await this.validateSolutioningExit(opportunity);
            if (!solutioningResult.passed) {
                errors.push(solutioningResult.message);
            }
        }

        // Closing exit (required for 4 - Committed or Closed - Joined)
        if (['4 - Committed', 'Closed - Joined'].includes(targetStage)) {
            // AR Group cannot manually move to these stages
            if (recordType === 'AR Group') {
                return {
                    passed: false,
                    message: targetStage === 'Closed - Joined'
                        ? 'Group opportunities automatically move to Closed - Joined after all related individual opportunities have moved to Closed - Joined.'
                        : 'Group opportunities automatically move to 4 - Committed after all related individual opportunities have moved to 4 - Committed.'
                };
            }

            const closingResult = await this.validateClosingExit(opportunity);
            if (!closingResult.passed) {
                errors.push(closingResult.message);
            }
        }

        if (errors.length > 0) {
            return { passed: false, message: errors.join(' ') };
        }

        return { passed: true, message: null };
    }

    /**
     * Validate Discovery exit requirements (Blueprint §14.3)
     */
    async validateDiscoveryExit(opportunity) {
        const missing = [];

        // Required fields for all types
        if (!opportunity.affiliationModel) missing.push('Affiliation Model');
        if (!opportunity.affiliationModelDetails) missing.push('Affiliation Model Details');
        if (!opportunity.iTATDate) missing.push('iTAT Date');
        if (!opportunity.iTATConfidenceRating) missing.push('iTAT Confidence Rating');

        // Activity requirements vary by type
        const ddCounts = await this.getDueDiligenceCounts(opportunity.id);
        const recordType = opportunity.recordType;

        if (recordType === 'DISAR') {
            // DISAR: 2 completed tasks OR 1 HOV-scheduled task, OR attestation bypass
            if (opportunity.attestation) {
                // Attestation bypass - pass
            } else if (ddCounts.completedTasks < 2 && ddCounts.hovTasks < 1) {
                missing.push('2 completed tasks or 1 HOV-scheduled task');
            }
        } else if (recordType === 'ISAR') {
            // ISAR: completedDDTasks + heldDDEvents >= 2
            if ((ddCounts.completedDDTasks + ddCounts.heldDDEvents) < 2) {
                missing.push('2 due-diligence activities (completed tasks or held events)');
            }
        } else if (recordType === 'AR') {
            // AR: completedDDTasks + heldDDEvents >= 2 OR HOV participants >= 1
            if ((ddCounts.completedDDTasks + ddCounts.heldDDEvents) < 2 && ddCounts.hovParticipants < 1) {
                missing.push('2 due-diligence activities or 1 HOV participant');
            }
        } else if (recordType === 'AR Group') {
            // AR Group: same as AR + wall-off check
            if ((ddCounts.completedDDTasks + ddCounts.heldDDEvents) < 2 && ddCounts.hovParticipants < 1) {
                missing.push('2 due-diligence activities or 1 HOV participant');
            }

            // Wall-off check for group children
            const wallOffCheck = await this.checkGroupWallOff(opportunity.id);
            if (wallOffCheck.hasWalledOff) {
                return {
                    passed: false,
                    message: 'One of the advisors related to this group opportunity is walled off. Please reach out to your divisional manager.'
                };
            }
        }

        // Check if child opportunity is trying to outrun parent group
        if (opportunity.parentGroupOpportunity) {
            const parent = await this.db.get('opportunities', opportunity.parentGroupOpportunity);
            if (parent && parent.stageName === '1 - Discovery') {
                return {
                    passed: false,
                    message: 'Individual opportunities automatically move to 2 - Solutioning after the group opportunity has moved to 2 - Solutioning.'
                };
            }
        }

        if (missing.length > 0) {
            return {
                passed: false,
                message: `Please complete the following before progressing to the next stage: ${missing.join(', ')}.`
            };
        }

        return { passed: true, message: null };
    }

    /**
     * Validate Solutioning exit requirements (Blueprint §14.4)
     */
    async validateSolutioningExit(opportunity) {
        const missing = [];
        const recordType = opportunity.recordType;

        if (recordType === 'DISAR') {
            if (!opportunity.kitReceivedDate) missing.push('Kit Received Date');
            if (!opportunity.approvedExpectedAUM) missing.push('Approved Expected AUM');
            if (!opportunity.offerLetterSent) missing.push('Offer Letter Sent');
        } else if (recordType === 'AR' || recordType === 'AR Group') {
            if (!opportunity.taWaived) {
                if (!opportunity.approvedExpectedAUM) missing.push('Approved Expected AUM');
                if (!opportunity.offerLetterSent) missing.push('Offer Letter Sent');
            }

            // Child can't go 2→3 while group is at 2 - Solutioning
            if (opportunity.parentGroupOpportunity) {
                const parent = await this.db.get('opportunities', opportunity.parentGroupOpportunity);
                if (parent && parent.stageName === '2 - Solutioning') {
                    return {
                        passed: false,
                        message: 'Individual opportunities automatically move to 3 - Closing after the group opportunity has moved to 3 - Closing.'
                    };
                }
            }
        } else if (recordType === 'ISAR') {
            if (!opportunity.taWaived) {
                if (!opportunity.approvedExpectedAUM) missing.push('Approved Expected AUM');
            }
        }

        if (missing.length > 0) {
            return {
                passed: false,
                message: `Please complete the following before progressing: ${missing.join(', ')}.`
            };
        }

        return { passed: true, message: null };
    }

    /**
     * Validate Closing exit requirements (Blueprint §14.5)
     */
    async validateClosingExit(opportunity) {
        const missing = [];
        const recordType = opportunity.recordType;

        if (recordType === 'DISAR') {
            if (!opportunity.signedOfferLetterReceived) missing.push('Signed Offer Letter Received');
            if (!opportunity.targetTATDate) missing.push('Target TAT Date');
            if (!opportunity.committedToJoin) missing.push('Committed to Join');
        } else if (['AR', 'ISAR'].includes(recordType)) {
            // Kit exemption for legacy-brokerage or Managed position
            const isExempt = opportunity.affiliationModel === 'Legacy Brokerage Model' ||
                opportunity.positionType === 'Managed';

            if (!isExempt && !opportunity.kitReceivedDate) {
                missing.push('Kit Received Date');
            }
            if (!opportunity.committedToJoin) missing.push('Committed to Join');
        }

        if (missing.length > 0) {
            return {
                passed: false,
                message: `Please complete the following before progressing: ${missing.join(', ')}.`
            };
        }

        return { passed: true, message: null };
    }

    // ===================================================================
    // DUE DILIGENCE ACTIVITIES (Blueprint §14.8-14.11)
    // ===================================================================

    /**
     * Get due diligence counts for stage gate validation
     */
    async getDueDiligenceCounts(opportunityId) {
        const activities = await this.getActivitiesForOpportunity(opportunityId);

        return {
            completedTasks: activities.filter(a =>
                a.activityType === 'Task' && a.status === 'Completed'
            ).length,
            completedDDTasks: activities.filter(a =>
                a.activityType === 'Task' &&
                a.dueDiligenceType === 'Due Diligence' &&
                a.status === 'Completed'
            ).length,
            heldDDEvents: activities.filter(a =>
                a.activityType === 'Event' &&
                a.dueDiligenceType === 'Due Diligence' &&
                a.meetingResult === 'Held'
            ).length,
            hovTasks: activities.filter(a =>
                a.subject && a.subject.includes('HOV')
            ).length,
            hovParticipants: activities.filter(a =>
                a.subject && a.subject.includes('HOV') && a.attendees && a.attendees.length > 0
            ).reduce((sum, a) => sum + (a.attendees ? a.attendees.length : 0), 0)
        };
    }

    /**
     * Create due diligence activity (Blueprint §14.8)
     */
    async createDueDiligenceActivity(opportunityId, activityData) {
        const opportunity = await this.db.get('opportunities', opportunityId);
        if (!opportunity) throw new Error('Opportunity not found');

        const activity = {
            relatedType: 'opportunity',
            relatedId: opportunityId,
            activityType: activityData.type, // 'Task' or 'Event'
            dueDiligenceType: 'Due Diligence',
            category: this.getDDCategory(opportunity.recordType),
            subject: activityData.subject,
            description: activityData.description || null,
            dueDate: activityData.dueDate || null,
            startDateTime: activityData.startDateTime || null,
            endDateTime: activityData.endDateTime || null,
            status: activityData.type === 'Task' ? 'Not Started' : 'Scheduled',
            ownerId: activityData.ownerId || opportunity.ownerId,

            // Event-specific
            meetingFormat: activityData.meetingFormat || null, // 'In-Person' or 'Virtual'
            meetingResult: null, // 'Held' or 'No Show' (set later)
            phoneNumber: activityData.phoneNumber || null,
            attendees: activityData.attendees || [],
            location: activityData.location || null,

            createdDate: new Date().toISOString(),
            lastModifiedDate: new Date().toISOString()
        };

        const id = await this.db.add('activities', activity);
        activity.id = id;

        // Update opportunity last activity date
        opportunity.lastActivityDate = new Date().toISOString();
        await this.db.update('opportunities', opportunity);

        // If this is a group opportunity, create group activity junction
        if (opportunity.recordType === 'AR Group' && activityData.selectedAdvisors) {
            await this.createGroupActivityLinks(opportunity.id, id, activityData.selectedAdvisors);
        }

        return activity;
    }

    /**
     * Get due diligence category by record type
     */
    getDDCategory(recordType) {
        if (recordType === 'AR' || recordType === 'AR Group') return 'AR Due Diligence';
        if (recordType === 'ISAR') return 'ISAR Due Diligence';
        if (recordType === 'DISAR') return 'DISAR Due Diligence';
        return 'Due Diligence';
    }

    /**
     * Complete a due diligence task (Blueprint §14.9)
     */
    async completeDueDiligenceTask(taskId) {
        const task = await this.db.get('activities', taskId);
        if (!task) throw new Error('Task not found');

        task.status = 'Completed';
        task.completedDate = new Date().toISOString();
        task.lastModifiedDate = new Date().toISOString();

        await this.db.update('activities', task);

        // Update opportunity last activity date
        if (task.relatedType === 'opportunity') {
            const opp = await this.db.get('opportunities', task.relatedId);
            if (opp) {
                opp.lastActivityDate = new Date().toISOString();
                await this.db.update('opportunities', opp);
            }
        }

        return task;
    }

    /**
     * Record event result (Blueprint §14.8)
     */
    async recordEventResult(eventId, result) {
        const event = await this.db.get('activities', eventId);
        if (!event) throw new Error('Event not found');

        event.meetingResult = result; // 'Held' or 'No Show'
        event.status = 'Completed';
        event.lastModifiedDate = new Date().toISOString();

        await this.db.update('activities', event);
        return event;
    }

    /**
     * Get activities for opportunity (Blueprint §14.11)
     */
    async getActivitiesForOpportunity(opportunityId) {
        try {
            const activities = await this.db.getByIndex('activities', 'relatedId', opportunityId);
            return activities.filter(a => a.relatedType === 'opportunity');
        } catch (e) {
            return [];
        }
    }

    /**
     * Get due diligence timeline (Blueprint §14.11)
     */
    async getDueDiligenceTimeline(opportunityId) {
        const activities = await this.getActivitiesForOpportunity(opportunityId);

        const ddActivities = activities.filter(a =>
            a.dueDiligenceType === 'Due Diligence'
        );

        // Sort by date descending
        ddActivities.sort((a, b) =>
            new Date(b.createdDate) - new Date(a.createdDate)
        );

        return {
            tasks: ddActivities.filter(a => a.activityType === 'Task'),
            events: ddActivities.filter(a => a.activityType === 'Event')
        };
    }

    // ===================================================================
    // GROUP OPPORTUNITY MANAGEMENT (Blueprint §9)
    // ===================================================================

    /**
     * Create group opportunity (Blueprint §9.1)
     */
    async createGroupOpportunity(groupData) {
        const { primaryAdvisorId, secondaryAdvisorIds, groupStage, ownerId } = groupData;

        const primaryPerson = await this.db.get('personAccounts', primaryAdvisorId);
        if (!primaryPerson) throw new Error('Primary advisor not found');

        // Create the group opportunity
        const group = await this.createOpportunity({
            recordType: 'AR Group',
            accountId: primaryAdvisorId, // Network account
            stageName: groupStage || '1 - Discovery',
            ownerId: ownerId,
            name: `${primaryPerson.firstName} ${primaryPerson.lastName} Group`
        });

        // Create primary child opportunity
        const primaryChild = await this.createChildOpportunity(group.id, primaryAdvisorId, groupStage, true);

        const results = {
            group: group,
            children: [primaryChild],
            skipped: []
        };

        // Process secondary advisors
        for (const advisorId of (secondaryAdvisorIds || [])) {
            const person = await this.db.get('personAccounts', advisorId);
            if (!person) {
                results.skipped.push({ accountId: advisorId, reason: 'Account not found' });
                continue;
            }

            // Skip if walled off
            if (person.wallOff) {
                await this.stampStagingFields(person, 'Walled Off', group.id);
                results.skipped.push({ accountId: advisorId, reason: 'Walled Off' });
                continue;
            }

            // Skip if has active AR opportunity
            if (person.activeAR) {
                await this.stampStagingFields(person, 'Open Opportunity Exist', group.id);
                results.skipped.push({ accountId: advisorId, reason: 'Open Opportunity Exist' });
                continue;
            }

            // Create child opportunity
            const child = await this.createChildOpportunity(group.id, advisorId, groupStage, false);
            results.children.push(child);
        }

        // Update group advisor count
        await this.recountGroupAdvisors(group.id);

        return results;
    }

    /**
     * Create group opportunity FROM LEAD (Blueprint §9.1 Path D)
     * Full implementation with lead conversion, activity rollover, back-sync
     */
    async createGroupOpportunityFromLead(groupData) {
        const {
            sourceLeadId,           // Primary advisor's lead
            secondaryAdvisorIds,    // Array of account IDs to include
            groupStage,             // Initial stage
            ownerId,                // Owner
            groupName,              // Custom group name
            networkAccountName      // Name for the new network/firm account
        } = groupData;

        const results = {
            group: null,
            networkAccount: null,
            children: [],
            processed: [],
            skipped: [],
            totals: { aum: 0, gdc: 0 }
        };

        // 1. Get source lead and validate
        const sourceLead = await this.db.get('leads', sourceLeadId);
        if (!sourceLead) throw new Error('Source lead not found');

        const primaryPerson = await this.db.get('personAccounts', sourceLead.relatedAccountId);
        if (!primaryPerson) throw new Error('Primary advisor not found');

        // 2. Create Network/Firm Account (Blueprint §5.2)
        // Store as a person account with accountType 'Enterprise' (since we don't have separate enterprises store)
        const networkAccount = {
            accountType: 'Enterprise',
            firstName: '',
            lastName: '',
            firmName: networkAccountName || `${primaryPerson.firstName} ${primaryPerson.lastName} Network`,
            email: '',
            phone: '',
            crd: `NET-${Date.now()}`, // Unique CRD for network account
            createdDate: new Date().toISOString(),
            lastModifiedDate: new Date().toISOString()
        };
        const networkAccountId = await this.db.add('personAccounts', networkAccount);
        results.networkAccount = { ...networkAccount, id: networkAccountId };

        // 3. Create Group Opportunity (Blueprint §5.2)
        const group = await this.createOpportunity({
            recordType: 'AR Group',
            accountId: networkAccountId,  // Network account
            stageName: groupStage || '1 - Discovery',
            ownerId: ownerId,
            name: groupName || `${primaryPerson.firstName} ${primaryPerson.lastName} Group`,
            numberOfAdvisors: 0  // Will be updated after children created
        });
        results.group = group;

        // 4. Validate and categorize secondary advisors
        const secondaryAdvisorsToProcess = [];

        for (const advisorId of (secondaryAdvisorIds || [])) {
            // Skip if it's the primary advisor itself
            if (advisorId === sourceLead.relatedAccountId) {
                continue;
            }

            const person = await this.db.get('personAccounts', advisorId);
            if (!person) {
                results.skipped.push({
                    accountId: advisorId,
                    name: 'Unknown',
                    reason: 'Account not found'
                });
                continue;
            }

            // Skip if walled off (Blueprint §9.1)
            if (person.wallOff) {
                await this.stampStagingFields(person, 'Walled Off', group.id);
                results.skipped.push({
                    accountId: advisorId,
                    name: `${person.firstName} ${person.lastName}`,
                    reason: 'Walled Off'
                });
                continue;
            }

            // Skip if has active AR opportunity (Blueprint §9.1)
            const hasActiveOpp = await this.hasActiveOpportunity(advisorId, 'AR');
            if (hasActiveOpp) {
                await this.stampStagingFields(person, 'Open Opportunity Exist', group.id);
                results.skipped.push({
                    accountId: advisorId,
                    name: `${person.firstName} ${person.lastName}`,
                    reason: 'Open Opportunity Exist'
                });
                continue;
            }

            secondaryAdvisorsToProcess.push(advisorId);
        }

        // 5. Query leads for secondary advisors (Blueprint §9.1)
        const allLeads = await this.db.getAll('leads');
        const leadsByAccount = {};

        console.log('[Group Creation] Total leads in DB:', allLeads.length);
        console.log('[Group Creation] Secondary advisors to process:', secondaryAdvisorsToProcess);

        // Log a sample lead to see its structure
        if (allLeads.length > 0) {
            console.log('[Group Creation] Sample lead structure:', {
                id: allLeads[0].id,
                relatedAccountId: allLeads[0].relatedAccountId,
                recordType: allLeads[0].recordType,
                leadStatus: allLeads[0].leadStatus,
                conversionFlag: allLeads[0].conversionFlag
            });
        }

        for (const advisorId of secondaryAdvisorsToProcess) {
            // Log all leads for this advisor (before filtering)
            const allLeadsForAdvisor = allLeads.filter(l => l.relatedAccountId === advisorId);
            console.log(`[Group Creation] Advisor ${advisorId} - Total leads (any status): ${allLeadsForAdvisor.length}`);
            if (allLeadsForAdvisor.length > 0) {
                console.log(`[Group Creation] Advisor ${advisorId} - Lead details:`, allLeadsForAdvisor.map(l => ({
                    id: l.id,
                    recordType: l.recordType,
                    leadStatus: l.leadStatus,
                    conversionFlag: l.conversionFlag
                })));
            }

            const leads = allLeads.filter(l =>
                l.relatedAccountId === advisorId &&
                l.recordType === 'AR' &&
                !l.conversionFlag &&  // FIXED: handles both undefined and false
                !['Closed', 'Closed - Not Converted', 'Cancelled'].includes(l.leadStatus)
            ).sort((a, b) => new Date(b.lastModifiedDate) - new Date(a.lastModifiedDate));

            console.log(`[Group Creation] Advisor ${advisorId} has ${leads.length} open AR leads after filtering`);
            if (leads.length > 0) {
                console.log(`[Group Creation] Lead IDs for advisor ${advisorId}:`, leads.map(l => l.id));
                leadsByAccount[advisorId] = leads;
            }
        }

        // 6. Convert source lead to primary child opportunity (Blueprint §9.1)
        const primaryChild = await this.convertLeadToChildOpportunity(
            sourceLead,
            group.id,
            groupStage,
            true,  // isPrimary
            sourceLead,  // source lead for attribution
            null  // no duplicate handling for primary
        );
        results.children.push(primaryChild);
        results.processed.push({
            accountId: primaryPerson.id,
            name: `${primaryPerson.firstName} ${primaryPerson.lastName}`,
            source: 'Source Lead',
            leadId: sourceLead.id,
            aum: primaryChild.unverifiedAUM || 0,
            gdc: primaryChild.estimatedGDC || 0
        });
        results.totals.aum += primaryChild.unverifiedAUM || 0;
        results.totals.gdc += primaryChild.estimatedGDC || 0;

        // 7. Process secondary advisors (Blueprint §9.1)
        for (const advisorId of secondaryAdvisorsToProcess) {
            const person = await this.db.get('personAccounts', advisorId);
            const leads = leadsByAccount[advisorId] || [];
            let child;
            let processedEntry;

            if (leads.length > 0) {
                // Has lead(s): Convert the newest, cancel duplicates
                const winnerLead = leads[0];
                const duplicateLeads = leads.slice(1);

                // Convert winner lead
                child = await this.convertLeadToChildOpportunity(
                    winnerLead,
                    group.id,
                    groupStage,
                    false,  // not primary
                    sourceLead,  // source lead for attribution
                    duplicateLeads  // duplicate leads to cancel
                );

                processedEntry = {
                    accountId: advisorId,
                    name: `${person.firstName} ${person.lastName}`,
                    source: `Lead ${winnerLead.id}`,
                    leadId: winnerLead.id,
                    aum: child.unverifiedAUM || 0,
                    gdc: child.estimatedGDC || 0
                };
            } else {
                // No lead: Create from account data
                child = await this.createChildFromAccount(
                    person,
                    group.id,
                    groupStage,
                    sourceLead  // source lead for attribution
                );

                processedEntry = {
                    accountId: advisorId,
                    name: `${person.firstName} ${person.lastName}`,
                    source: 'Account',
                    leadId: null,
                    aum: child.unverifiedAUM || 0,
                    gdc: child.estimatedGDC || 0
                };
            }

            results.children.push(child);
            results.processed.push(processedEntry);
            results.totals.aum += processedEntry.aum;
            results.totals.gdc += processedEntry.gdc;
        }

        // 8. Back-sync to group opportunity (Blueprint §7.3)
        await this.backSyncToGroup(group.id, primaryChild, results.totals);

        // 9. Update group advisor count (Blueprint §9.3)
        await this.recountGroupAdvisors(group.id);

        return results;
    }

    /**
     * Convert a lead to a child opportunity within a group (Blueprint §9.1)
     */
    async convertLeadToChildOpportunity(lead, groupId, groupStage, isPrimary, sourceLead, duplicateLeads) {
        const person = await this.db.get('personAccounts', lead.relatedAccountId);
        if (!person) throw new Error('Related person not found');

        // Build child opportunity from lead (Blueprint §9.1 field mapping)
        const child = {
            recordType: 'AR',
            accountId: lead.relatedAccountId,
            stageName: groupStage || '1 - Discovery',
            parentGroupOpportunity: groupId,
            primaryOpportunity: isPrimary,
            name: `${person.firstName} ${person.lastName} - AR`,

            // Close date: today + 30 days for group children
            closeDate: this.addDays(new Date(), 30).toISOString().split('T')[0],

            // Links
            leadId: lead.id,

            // Attribution from SOURCE lead (Blueprint §9.1)
            campaignId: sourceLead.campaignId || null,
            campaignName: sourceLead.campaignName || null,
            primaryLeadSource: sourceLead.primaryLeadSource || null,
            primaryLeadSourceType: sourceLead.primaryLeadSourceType || null,
            secondaryLeadSource: sourceLead.secondaryLeadSource || null,
            secondaryLeadSourceType: sourceLead.secondaryLeadSourceType || null,

            // From individual lead (if available)
            integrationId: lead.integrationId || null,
            reasonsForMove: lead.reasonsForMove || null,
            hurdlesForMove: lead.hurdlesForMove || null,
            reasonsForMoveDetails: lead.reasonsForMoveDetails || null,
            concernsObstaclesNotes: lead.concernsObstaclesNotes || null,

            // ORF/Referral: from individual lead if available, else from source lead
            referralNumber: lead.recruitingReferralID || sourceLead.recruitingReferralID || null,
            orfAccount: lead.orfAccount || sourceLead.orfAccount || null,
            orfContact: lead.orfContact || sourceLead.orfContact || null,

            // From account
            unverifiedAUM: person.aum || null,
            estimatedGDC: person.gdc || null,
            arTerritory: lead.arTerritory || null,

            // Timestamps
            createdDate: new Date().toISOString(),
            lastModifiedDate: new Date().toISOString(),
            lastActivityDate: lead.lastActivityDate || null
        };

        const childId = await this.db.add('opportunities', child);
        child.id = childId;

        // Close the lead (Blueprint §9.1)
        // Fetch fresh from DB to ensure we have the latest version
        console.log(`[Lead Conversion] Closing lead ${lead.id} for child opportunity ${childId}`);
        const freshLead = await this.db.get('leads', lead.id);
        if (freshLead) {
            console.log(`[Lead Conversion] Fresh lead ${lead.id} fetched, current status: ${freshLead.leadStatus}`);
            freshLead.leadStatus = 'Closed';
            freshLead.status = 'Closed';
            freshLead.conversionFlag = true;
            freshLead.convertedDate = new Date().toISOString();
            freshLead.opportunityId = childId;
            freshLead.updatedByFlow = true;
            await this.db.update('leads', freshLead);
            console.log(`[Lead Conversion] Lead ${lead.id} updated to Closed`);
        } else {
            console.error(`[Lead Conversion] ERROR: Could not fetch lead ${lead.id} from database!`);
        }

        // Cancel duplicate leads if any (Blueprint §9.1)
        if (duplicateLeads && duplicateLeads.length > 0) {
            for (const dupLead of duplicateLeads) {
                // Fetch fresh from DB to ensure we have the latest version
                const freshDupLead = await this.db.get('leads', dupLead.id);
                if (freshDupLead) {
                    freshDupLead.leadStatus = 'Cancelled';
                    freshDupLead.status = 'Closed';
                    freshDupLead.updatedByFlow = true;
                    freshDupLead.lastModifiedDate = new Date().toISOString();
                    await this.db.update('leads', freshDupLead);
                }
            }
        }

        // Roll over activities from lead to opportunity (Blueprint §12.5)
        await this.rolloverActivitiesForGroup(lead.id, childId);

        // Roll over product mix from lead to opportunity (Blueprint §9.1)
        await this.rolloverProductMix(lead.id, childId);

        // Mark person as having active AR
        person.activeAR = true;
        await this.db.update('personAccounts', person);

        return child;
    }

    /**
     * Create child opportunity from account data (no lead) (Blueprint §9.1)
     */
    async createChildFromAccount(person, groupId, groupStage, sourceLead) {
        const child = {
            recordType: 'AR',
            accountId: person.id,
            stageName: groupStage || '1 - Discovery',
            parentGroupOpportunity: groupId,
            primaryOpportunity: false,
            name: `${person.firstName} ${person.lastName} - AR`,

            // Close date: today + 30 days
            closeDate: this.addDays(new Date(), 30).toISOString().split('T')[0],

            // Attribution from SOURCE lead
            campaignId: sourceLead.campaignId || null,
            campaignName: sourceLead.campaignName || null,
            primaryLeadSource: sourceLead.primaryLeadSource || null,
            primaryLeadSourceType: sourceLead.primaryLeadSourceType || null,
            secondaryLeadSource: sourceLead.secondaryLeadSource || null,
            secondaryLeadSourceType: sourceLead.secondaryLeadSourceType || null,

            // ORF/Referral from source lead
            referralNumber: sourceLead.recruitingReferralID || null,
            orfAccount: sourceLead.orfAccount || null,
            orfContact: sourceLead.orfContact || null,

            // From account
            unverifiedAUM: person.aum || null,
            estimatedGDC: person.gdc || null,
            arTerritory: person.territory || null,

            // Timestamps
            createdDate: new Date().toISOString(),
            lastModifiedDate: new Date().toISOString()
        };

        const childId = await this.db.add('opportunities', child);
        child.id = childId;

        // Mark person as having active AR
        person.activeAR = true;
        await this.db.update('personAccounts', person);

        return child;
    }

    /**
     * Back-sync values to group opportunity (Blueprint §7.3)
     */
    async backSyncToGroup(groupId, primaryChild, totals) {
        const group = await this.db.get('opportunities', groupId);
        if (!group) return;

        // Write auto-populated values from primary child back to group
        group.leadId = primaryChild.leadId || null;
        group.primaryLeadSource = primaryChild.primaryLeadSource || null;
        group.primaryLeadSourceType = primaryChild.primaryLeadSourceType || null;
        group.secondaryLeadSource = primaryChild.secondaryLeadSource || null;
        group.secondaryLeadSourceType = primaryChild.secondaryLeadSourceType || null;
        group.arTerritory = primaryChild.arTerritory || null;
        group.referralNumber = primaryChild.referralNumber || null;
        group.orfAccount = primaryChild.orfAccount || null;
        group.orfContact = primaryChild.orfContact || null;

        // Aggregate totals
        group.unverifiedAUM = totals.aum;
        group.estimatedGDC = totals.gdc;

        group.lastModifiedDate = new Date().toISOString();
        await this.db.update('opportunities', group);
    }

    /**
     * Roll over activities from lead to child opportunity (Blueprint §12.5)
     */
    async rolloverActivitiesForGroup(leadId, opportunityId) {
        // Check if activities store exists
        if (!this.db.db.objectStoreNames.contains('activities')) {
            return 0;
        }

        const allActivities = await this.db.getAll('activities');
        const leadActivities = allActivities.filter(a =>
            a.relatedTo === leadId &&
            a.relatedToType === 'Lead' &&
            a.subtype !== 'Cadence'  // Cadence tasks stay behind
        );

        for (const activity of leadActivities) {
            activity.relatedTo = opportunityId;
            activity.relatedToType = 'Opportunity';
            activity.lastModifiedDate = new Date().toISOString();
            await this.db.update('activities', activity);
        }

        return leadActivities.length;
    }

    /**
     * Roll over product mix from lead to opportunity (Blueprint §9.1)
     */
    async rolloverProductMix(leadId, opportunityId) {
        // Check if productMix store exists
        if (!this.db.db.objectStoreNames.contains('productMix')) {
            return 0;
        }

        const allProductMix = await this.db.getAll('productMix');
        const leadProductMix = allProductMix.filter(pm => pm.leadId === leadId);

        for (const pm of leadProductMix) {
            pm.leadId = null;
            pm.opportunityId = opportunityId;
            await this.db.update('productMix', pm);
        }

        return leadProductMix.length;
    }

    /**
     * Check if account has active opportunity of a given type
     */
    async hasActiveOpportunity(accountId, recordType) {
        const allOpportunities = await this.db.getAll('opportunities');
        return allOpportunities.some(o =>
            o.account === accountId &&
            o.recordType === recordType &&
            !['Closed - Lost', 'Closed - Joined'].includes(o.stageName)
        );
    }

    /**
     * Validate advisors for group creation (preview step)
     * Returns categorized advisors: processable vs skipped
     */
    async validateAdvisorsForGroup(sourceLeadId, secondaryAdvisorIds) {
        const results = {
            processable: [],
            skipped: []
        };

        const sourceLead = await this.db.get('leads', sourceLeadId);
        if (!sourceLead) throw new Error('Source lead not found');

        const primaryPerson = await this.db.get('personAccounts', sourceLead.relatedAccountId);
        if (!primaryPerson) throw new Error('Primary advisor not found');

        // Add primary advisor
        results.processable.push({
            accountId: primaryPerson.id,
            name: `${primaryPerson.firstName} ${primaryPerson.lastName}`,
            firmName: primaryPerson.firmName || '',
            aum: primaryPerson.aum || 0,
            gdc: primaryPerson.gdc || 0,
            source: 'Source Lead',
            leadId: sourceLead.id,
            isPrimary: true
        });

        // Query all leads once
        const allLeads = await this.db.getAll('leads');

        // Process secondary advisors
        for (const advisorId of (secondaryAdvisorIds || [])) {
            if (advisorId === sourceLead.relatedAccountId) {
                continue;  // Skip primary advisor
            }

            const person = await this.db.get('personAccounts', advisorId);
            if (!person) {
                results.skipped.push({
                    accountId: advisorId,
                    name: 'Unknown',
                    reason: 'Account not found'
                });
                continue;
            }

            // Check wall-off
            if (person.wallOff) {
                results.skipped.push({
                    accountId: advisorId,
                    name: `${person.firstName} ${person.lastName}`,
                    reason: 'Walled Off'
                });
                continue;
            }

            // Check active opportunity
            const hasActiveOpp = await this.hasActiveOpportunity(advisorId, 'AR');
            if (hasActiveOpp) {
                results.skipped.push({
                    accountId: advisorId,
                    name: `${person.firstName} ${person.lastName}`,
                    reason: 'Open Opportunity Exist'
                });
                continue;
            }

            // Find leads for this advisor
            const leads = allLeads.filter(l =>
                l.relatedAccountId === advisorId &&
                l.recordType === 'AR' &&
                !l.conversionFlag &&  // FIXED: handles both undefined and false
                !['Closed', 'Closed - Not Converted', 'Cancelled'].includes(l.leadStatus)
            ).sort((a, b) => new Date(b.lastModifiedDate) - new Date(a.lastModifiedDate));

            const source = leads.length > 0 ? `Lead ${leads[0].id}` : 'Account';
            const leadId = leads.length > 0 ? leads[0].id : null;

            results.processable.push({
                accountId: advisorId,
                name: `${person.firstName} ${person.lastName}`,
                firmName: person.firmName || '',
                aum: person.aum || 0,
                gdc: person.gdc || 0,
                source: source,
                leadId: leadId,
                isPrimary: false
            });
        }

        return results;
    }

    /**
     * Create child opportunity for a group
     */
    async createChildOpportunity(groupId, advisorId, stage, isPrimary) {
        const person = await this.db.get('personAccounts', advisorId);

        const child = await this.createOpportunity({
            recordType: 'AR',
            accountId: advisorId,
            account: advisorId,  // Link to Prospect account for borrower creation
            stageName: stage || '1 - Discovery',
            parentGroupOpportunity: groupId,
            primaryOpportunity: isPrimary
        });

        // Set close date to today + 30 days for group children
        child.closeDate = this.addDays(new Date(), 30).toISOString().split('T')[0];
        await this.db.update('opportunities', child);

        // Mark person as having active AR
        person.activeAR = true;
        await this.db.update('personAccounts', person);

        return child;
    }

    /**
     * Stamp staging fields on skipped accounts
     */
    async stampStagingFields(person, reason, groupId) {
        person.stagedReason = reason;
        person.stagedGroupId = groupId;
        person.stagedDate = new Date().toISOString().split('T')[0];
        await this.db.update('personAccounts', person);
    }

    /**
     * Recount group advisors (Blueprint §9.3)
     */
    async recountGroupAdvisors(groupId) {
        const group = await this.db.get('opportunities', groupId);
        if (!group || group.recordType !== 'AR Group') return;

        const children = await this.getChildOpportunities(groupId);
        const liveChildren = children.filter(c =>
            c.recordType === 'AR' && c.stageName !== 'Closed - Lost'
        );

        group.numberOfAdvisors = liveChildren.length;
        group.lastModifiedDate = new Date().toISOString();
        await this.db.update('opportunities', group);

        return group.numberOfAdvisors;
    }

    /**
     * Cascade group closed-lost to children (Blueprint §9.5)
     */
    async cascadeGroupClosedLost(group) {
        const children = await this.getChildOpportunities(group.id);
        const liveChildren = children.filter(c => c.stageName !== 'Closed - Lost');

        // Check if any child has already joined
        const joinedChild = liveChildren.find(c => c.stageName === 'Closed - Joined');
        if (joinedChild) {
            throw new Error('A member of this group opportunity has already joined. Please work with Sales Enablement to correct this Opportunity.');
        }

        // Cascade to all live children
        for (const child of liveChildren) {
            child.stageName = 'Closed - Lost';
            child.closedLostNotes = group.closedLostNotes;
            child.closedLostOutcome = group.closedLostOutcome;
            child.lossReasons = group.lossReasons;
            child.lostTo = group.lostTo;
            child.isClosedByGroup = true;
            child.updatedByFlow = true;
            child.closeDate = new Date().toISOString().split('T')[0];
            child.stageChangeDate = new Date().toISOString();
            await this.db.update('opportunities', child);
        }

        return liveChildren.length;
    }

    /**
     * Check for walled-off advisors in a group (Blueprint §14.6)
     */
    async checkGroupWallOff(groupId) {
        const children = await this.getChildOpportunities(groupId);
        const nonWalledOffChildren = children.filter(c => !c.wallOffTriggered);

        for (const child of nonWalledOffChildren) {
            // Skip if child doesn't have an account reference
            if (!child.account) {
                console.warn('Child opportunity missing account reference:', child.id);
                continue;
            }

            const person = await this.db.get('personAccounts', child.account);
            if (person && person.wallOff) {
                return { hasWalledOff: true, advisorId: child.account };
            }
        }

        return { hasWalledOff: false };
    }

    /**
     * Create group activity links (Blueprint §9.7)
     */
    async createGroupActivityLinks(groupId, activityId, advisorIds) {
        // For simplicity, store selected advisors on the activity itself
        const activity = await this.db.get('activities', activityId);
        if (activity) {
            activity.groupOpportunityId = groupId;
            activity.linkedAdvisors = advisorIds;
            await this.db.update('activities', activity);
        }
    }

    // ===================================================================
    // HEALTHY PIPELINE (Blueprint §12)
    // ===================================================================

    /**
     * Compute healthy pipeline flag for all opportunities
     */
    async computeHealthyPipeline() {
        const opportunities = await this.db.getAll('opportunities');
        const updated = [];

        for (const opp of opportunities) {
            if (!opp.stageChangeDate) continue;

            const affiliationModel = opp.affiliationModel;
            const stageChangeDate = new Date(opp.stageChangeDate);
            const daysSinceChange = Math.floor((Date.now() - stageChangeDate) / (1000 * 60 * 60 * 24));

            let newHealthy = null;

            // Group A: Check specific stage thresholds
            if (this.AFFILIATION_GROUPS.A.includes(affiliationModel)) {
                const threshold = this.HEALTHY_THRESHOLDS[opp.stageName];
                if (threshold && daysSinceChange > threshold) {
                    newHealthy = false;
                }
            }
            // Group B: Always healthy
            else if (this.AFFILIATION_GROUPS.B.includes(affiliationModel)) {
                newHealthy = true;
            }
            // Group C (or null): Use 'any' threshold
            else {
                const threshold = this.HEALTHY_THRESHOLDS['any'];
                if (daysSinceChange > threshold) {
                    newHealthy = false;
                }
            }

            // Update if changed
            if (newHealthy !== null && opp.healthyPipeline !== newHealthy) {
                opp.healthyPipeline = newHealthy;
                opp.lastModifiedDate = new Date().toISOString();
                await this.db.update('opportunities', opp);
                updated.push(opp.id);
            }
        }

        return updated;
    }

    // ===================================================================
    // UPDATE OPPORTUNITY FIELDS
    // ===================================================================

    /**
     * Update opportunity fields
     */
    async updateOpportunity(opportunityId, updates) {
        const opportunity = await this.db.get('opportunities', opportunityId);
        if (!opportunity) throw new Error('Opportunity not found');

        // Apply updates
        Object.assign(opportunity, updates);
        opportunity.lastModifiedDate = new Date().toISOString();

        await this.db.update('opportunities', opportunity);
        return opportunity;
    }

    // ===================================================================
    // UTILITY METHODS
    // ===================================================================

    addDays(date, days) {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    }

    formatCurrency(value) {
        if (!value) return '-';
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(value);
    }

    formatDate(dateStr) {
        if (!dateStr) return '-';
        return new Date(dateStr).toLocaleDateString();
    }
}
