/**
 * Case Manager - Onboarding Case Management
 * Implements the Onboarding Case Blueprint specification
 * Manages cases from kit received to transition complete
 */

class CaseManager {
    constructor(database) {
        this.db = database;

        // Case Types (§4.2)
        this.CASE_TYPES = {
            REGISTERED: 'Registered',
            TO_BE_REGISTERED: 'To Be Registered',
            NON_REGISTERED: 'Non-Registered'
        };

        // Case Statuses (§6.1)
        this.STATUSES = {
            PREPARING: 'Preparing for Onboarding',
            ACTIVELY_ONBOARDING: 'Actively Onboarding',
            OPEN_EXAM_WINDOW: 'Open Exam Window',
            ACTIVELY_TRANSITIONING: 'Actively Transitioning Business',
            TRANSITION_COMPLETE: 'Transition Complete',
            WITHDRAWN: 'Withdrawn'
        };

        // Status arrays for filtering
        this.OPEN_STATUSES = [
            this.STATUSES.PREPARING,
            this.STATUSES.ACTIVELY_ONBOARDING,
            this.STATUSES.OPEN_EXAM_WINDOW,
            this.STATUSES.ACTIVELY_TRANSITIONING
        ];

        this.CLOSED_STATUSES = [
            this.STATUSES.TRANSITION_COMPLETE,
            this.STATUSES.WITHDRAWN
        ];

        // Status progression order (for stage strip)
        this.STATUS_ORDER = [
            this.STATUSES.PREPARING,
            this.STATUSES.ACTIVELY_ONBOARDING,
            this.STATUSES.OPEN_EXAM_WINDOW,
            this.STATUSES.ACTIVELY_TRANSITIONING,
            this.STATUSES.TRANSITION_COMPLETE
        ];

        // Valid status transitions (§6.1)
        this.VALID_TRANSITIONS = {
            [this.STATUSES.PREPARING]: [this.STATUSES.ACTIVELY_ONBOARDING, this.STATUSES.ACTIVELY_TRANSITIONING, this.STATUSES.WITHDRAWN],
            [this.STATUSES.ACTIVELY_ONBOARDING]: [this.STATUSES.OPEN_EXAM_WINDOW, this.STATUSES.ACTIVELY_TRANSITIONING, this.STATUSES.WITHDRAWN],
            [this.STATUSES.OPEN_EXAM_WINDOW]: [this.STATUSES.ACTIVELY_TRANSITIONING, this.STATUSES.TRANSITION_COMPLETE, this.STATUSES.WITHDRAWN],
            [this.STATUSES.ACTIVELY_TRANSITIONING]: [this.STATUSES.TRANSITION_COMPLETE, this.STATUSES.WITHDRAWN],
            [this.STATUSES.TRANSITION_COMPLETE]: [],
            [this.STATUSES.WITHDRAWN]: []
        };

        // Background Review Status values (§10)
        this.BR_STATUSES = {
            PENDING: 'Pending',
            ASSIGNED_TO_ANALYST: 'Assigned to Background Analyst',
            PENDING_SUPERVISION: 'Pending Supervision Review',
            PENDING_BTP: 'Pending BTP',
            PENDING_PROSPECT_1: 'Pending Prospect 1',
            PENDING_PROSPECT_2: 'Pending Prospect 2',
            PENDING_PROSPECT_3: 'Pending Prospect 3',
            SUPERVISION_ESCALATED: 'Supervision Escalated',
            CREDIT_FREEZE: 'Credit Freeze',
            APPROVED: 'Approved',
            DENIED: 'Denied',
            WITHDRAWN: 'Withdrawn'
        };

        this.BR_TERMINAL = ['Approved', 'Denied', 'Withdrawn'];
        this.BR_PENDING_SET = [
            'Pending Prospect - Pre Adverse', 'Pending BD', 'Pending BTP - More Info Requested',
            'Pending BTP - CRD Language Required', 'Credit Freeze',
            'Pending Prospect 1', 'Pending Prospect 2', 'Pending Prospect 3'
        ];

        // OBA Review Status values (§10)
        this.OBA_STATUSES = {
            PENDING_BTP: 'Pending BTP',
            WAITING_ADVISOR: 'Waiting Advisor',
            OBA_ESCALATED: 'OBA Escalated',
            COMPLETED: 'OBA Review Completed',
            WITHDRAWN: 'Withdrawn'
        };

        this.OBA_TERMINAL = ['OBA Review Completed', 'Withdrawn'];

        // MRR Status values (§10)
        this.MRR_STATUSES = {
            PENDING: 'Pending',
            IN_PROGRESS: 'In Progress',
            UNDER_REVIEW: 'Under Review',
            COMPLETE: 'Complete',
            REJECTED: 'Rejected',
            WITHDRAWN: 'Withdrawn'
        };

        this.MRR_TERMINAL = ['Complete', 'Rejected', 'Withdrawn'];

        // Form U4 Status values
        this.U4_STATUSES = {
            REQUESTED: 'U4 Requested',
            NIGO: 'U4 NIGO',
            READY_FOR_REVIEW: 'U4 Ready for Review',
            SENT_FOR_SIGNATURES: 'U4 Sent for Signatures',
            SUBMITTED: 'U4 Submitted',
            APPROVED: 'U4 Approved and Registered'
        };

        // BAU Readiness values (§6.2 - Acclimation hand-off)
        this.BAU_READINESS = {
            READY_FOR_RM_INTRO: 'Ready for RM intro',
            RM_INTRO_COMPLETE: 'RM intro complete',
            READY_FOR_ADVISOR_RELATIONS: 'Ready for Advisor Relations',
            REFERRED_TO_ACCLIMATION: 'Referred to Acclimation',
            ACCEPTED_BY_ACCLIMATION: 'Accepted by Acclimation',
            DENIED_ACCLIMATION: 'Denied Acclimation - Refer to RM'
        };

        // Exam Types (§5.7)
        this.EXAM_TYPES = [
            'SIE', '3', '4', '6', '7', '9', '10', '14', '16', '22', '23', '24',
            '26', '27', '28', '30', '31', '32', '34', '39', '50', '51', '52',
            '53', '54', '57', '63', '65', '66', '79', '82', '86', '87', '99'
        ];

        // Case Team Roles (§5.8)
        this.TEAM_ROLES = [
            'Onboarding Partner', 'Onboarding Partner Secondary',
            'Regional Transition Partner', 'Regional Transition Partner Secondary',
            'Transition Support Partner', 'Transition Support Partner Secondary', 'Transition Support Partner Third',
            'Investment Transition Partner',
            'Specialist Lead',
            'Project Manager', 'Project Manager Secondary',
            'Conversion Consultant',
            'Offshore Reviewer',
            'Onboarding Background Analyst', 'Onboarding Background Analyst Backup',
            'Onboarding OBA Analyst', 'Onboarding OBA Analyst Backup',
            'Onboarding MRR Analyst',
            'Registrations Analyst',
            'Business Strategist',
            'OAR Analyst'
        ];

        // Role to field mapping for denormalization (§14.3)
        this.ROLE_FIELD_MAP = {
            'Onboarding Partner': 'onboardingPartner',
            'Regional Transition Partner': 'regionalTransitionPartner',
            'Transition Support Partner': 'transitionSupportPartner',
            'Investment Transition Partner': 'investmentTransitionPartner',
            'Onboarding Background Analyst': 'backgroundAnalyst',
            'Onboarding OBA Analyst': 'obaAnalyst',
            'Onboarding MRR Analyst': 'mrrAnalyst',
            'Registrations Analyst': 'registrationsAnalyst'
        };

        // Contact Roles (§14.2)
        this.CONTACT_ROLES = ['Supervising Advisor', 'Supported Advisor'];

        // Affiliation Types
        this.AFFILIATION_TYPES = [
            'W2', '1099', 'RIA Only', 'Hybrid', 'Insurance Only'
        ];

        // Review Levels
        this.REVIEW_LEVELS = ['OAR Review', 'Supervision Review', 'ARC Review'];

        // Supervision Regions
        this.SUPERVISION_REGIONS = ['IAS West', 'IAS East', 'IAS Central', 'IS', 'Strategic Wealth'];

        // Sequence tracking for case numbers
        this.caseSequence = 100000;
    }

    /**
     * Initialize sequences from existing data
     */
    async initSequences() {
        try {
            const cases = await this.db.getAll('cases');
            if (cases.length > 0) {
                const maxNum = Math.max(...cases.map(c => {
                    const match = c.caseNumber?.match(/CASE-(\d+)/);
                    return match ? parseInt(match[1]) : 0;
                }));
                this.caseSequence = Math.max(this.caseSequence, maxNum);
            }
        } catch (e) {
            console.log('Case sequence initialization skipped');
        }
    }

    /**
     * Generate next case number
     * Ensures uniqueness by checking existing numbers
     */
    async generateCaseNumber() {
        // Try up to 100 times to find a unique number
        for (let attempt = 0; attempt < 100; attempt++) {
            this.caseSequence++;
            const candidateNumber = `CASE-${this.caseSequence}`;

            // Check if this number already exists
            const exists = await this.caseNumberExists(candidateNumber);
            if (!exists) {
                return candidateNumber;
            }

            // If exists, log warning and try next number
            console.warn(`Case number ${candidateNumber} already exists, trying next...`);
        }

        // Fallback: use timestamp to ensure uniqueness
        const timestamp = Date.now();
        console.error('Could not generate sequential case number, using timestamp fallback');
        return `CASE-${timestamp}`;
    }

    /**
     * Check if a case number already exists
     */
    async caseNumberExists(caseNumber) {
        try {
            const cases = await this.db.getAll('cases');
            return cases.some(c => c.caseNumber === caseNumber);
        } catch (e) {
            console.error('Error checking case number existence:', e);
            return false;
        }
    }

    // ==================== CASE CRUD ====================

    /**
     * Create a new case
     * @param {Object} data - Case data
     * @returns {Object} Created case with id
     */
    async createCase(data) {
        const now = new Date().toISOString();

        // Get opportunity info for type mirror
        let opportunityRecordTypeName = null;
        if (data.opportunityId && typeof opportunityManager !== 'undefined') {
            const opp = await opportunityManager.getOpportunity(data.opportunityId);
            if (opp) {
                opportunityRecordTypeName = opp.recordType;
            }
        }

        const caseRecord = {
            caseNumber: await this.generateCaseNumber(),
            subject: data.subject || '',
            status: data.status || this.STATUSES.PREPARING,
            caseType: data.caseType || this.CASE_TYPES.REGISTERED,
            recordType: 'Onboarding & Transitions',

            // Links
            opportunityId: data.opportunityId || null,
            accountId: data.accountId || null,
            contactId: data.contactId || null,
            ownerId: data.ownerId || null,

            // Kit & Personal Data
            preferredName: data.preferredName || '',
            dateOfBirth: data.dateOfBirth || null,
            homeAddress: data.homeAddress || '',
            homeCity: data.homeCity || '',
            homeState: data.homeState || '',
            homePostalCode: data.homePostalCode || '',
            homeCountry: data.homeCountry || '',
            emailKit: data.emailKit || '',
            cellPhoneKit: data.cellPhoneKit || '',
            dbaName: data.dbaName || '',
            dbaEmail: data.dbaEmail || '',
            officeAddress: data.officeAddress || '',
            newOfficePhone: data.newOfficePhone || '',
            locationType: data.locationType || '',
            emailType: data.emailType || '',

            // Registration & Affiliation
            affiliationType: data.affiliationType || '',
            approvedAffiliationType: data.approvedAffiliationType || '',
            examsRequested: data.examsRequested || '',
            securitiesLicenses: data.securitiesLicenses || '',
            stateRegistrationsRequested: data.stateRegistrationsRequested || '',
            crdNumber: data.crdNumber || '',
            repId: data.repId || '',
            assistantId: data.assistantId || '',
            osjName: data.osjName || '',
            osjBranchId: data.osjBranchId || '',
            brokerDealer: data.brokerDealer || '',
            validatedBrokerDealer: data.validatedBrokerDealer || null,

            // Review Statuses
            backgroundReviewStatus: data.backgroundReviewStatus || '',
            backgroundReviewStatusDate: null,
            backgroundApprovalDate: null,
            obaReviewStatus: data.obaReviewStatus || '',
            obaReviewStatusDate: null,
            mrrStatus: data.mrrStatus || '',
            mrrStatusDate: null,
            nrpFormReviewStatus: data.nrpFormReviewStatus || '',
            nrpFormReviewStatusDate: null,
            formU4Status: data.formU4Status || '',
            reviewLevel: data.reviewLevel || '',
            supervisionRegion: data.supervisionRegion || '',

            // Review notes
            backgroundReviewNotes: data.backgroundReviewNotes || '',
            obaEscalationDetail: data.obaEscalationDetail || '',
            mrrComments: data.mrrComments || '',
            instructionsForRegistrations: data.instructionsForRegistrations || '',
            obasReceived: data.obasReceived || 0,
            obasReviewed: data.obasReviewed || 0,
            obasDisapproved: data.obasDisapproved || 0,

            // Flags
            additionalInfoRequired: 'No',
            stateSpecificRequirements: '',
            documentationCollectionComplete: data.documentationCollectionComplete || false,
            requestedCreditReport: data.requestedCreditReport || '',

            // Dates
            dateOfHireAffiliation: data.dateOfHireAffiliation || null,
            targetTATDate: data.targetTATDate || null,
            disarStartDate: data.disarStartDate || null,
            kitReceivedDate: data.kitReceivedDate || null,
            tatRequestStatus: data.tatRequestStatus || '',

            // Identifiers & Sync
            prospectId: data.prospectId || '',
            associateUid: data.associateUid || '',
            integrationId: data.integrationId || '',
            newColleagueSurveySent: false,
            inboundSyncMarker: '',
            syncToLegacy: false,

            // BAU Readiness
            bauReadiness: data.bauReadiness || '',

            // Opportunity Type Mirror
            opportunityRecordTypeName: opportunityRecordTypeName,

            // Denormalized team fields
            onboardingPartner: '',
            regionalTransitionPartner: '',
            transitionSupportPartner: '',
            investmentTransitionPartner: '',
            backgroundAnalyst: '',
            obaAnalyst: '',
            mrrAnalyst: '',
            registrationsAnalyst: '',

            // Timestamps
            createdDate: now,
            lastModifiedDate: now
        };

        // Derive type from licenses/exams if not set (§8.5)
        if (!data.caseType) {
            caseRecord.caseType = this.deriveType(caseRecord);
        }

        // Compute derived fields
        this.computeDerivedFields(caseRecord);

        const id = await this.db.add('cases', caseRecord);
        return { ...caseRecord, id };
    }

    /**
     * Derive case type from licenses and exams (§8.5)
     */
    deriveType(caseData) {
        if (caseData.securitiesLicenses) {
            return this.CASE_TYPES.REGISTERED;
        }
        if (caseData.examsRequested) {
            return this.CASE_TYPES.TO_BE_REGISTERED;
        }
        // Default to Registered if unknown
        return this.CASE_TYPES.REGISTERED;
    }

    /**
     * Get a case by ID
     */
    async getCase(id) {
        return await this.db.get('cases', id);
    }

    /**
     * Get all cases
     */
    async getAllCases() {
        return await this.db.getAll('cases');
    }

    /**
     * Get cases by status
     */
    async getCasesByStatus(status) {
        return await this.db.getByIndex('cases', 'status', status);
    }

    /**
     * Get cases for an opportunity
     */
    async getCasesForOpportunity(opportunityId) {
        return await this.db.getByIndex('cases', 'opportunityId', opportunityId);
    }

    /**
     * Get cases for an account
     */
    async getCasesForAccount(accountId) {
        return await this.db.getByIndex('cases', 'accountId', accountId);
    }

    /**
     * Update a case
     * @param {number} id - Case ID
     * @param {Object} updates - Fields to update
     * @returns {Object} Updated case
     */
    async updateCase(id, updates) {
        const caseRecord = await this.getCase(id);
        if (!caseRecord) {
            throw new Error('Case not found');
        }

        const prior = { ...caseRecord };

        // Apply updates
        const updated = {
            ...caseRecord,
            ...updates,
            lastModifiedDate: new Date().toISOString()
        };

        // Handle review status date stamping (§10.3)
        this.stampReviewDates(updated, prior);

        // Compute derived fields (§10.4)
        this.computeDerivedFields(updated);

        // Handle status auto-progression (§6.1)
        this.autoProgressStatus(updated, prior);

        // Save case
        await this.db.update('cases', updated);

        // Handle opportunity integration (§9)
        await this.handleOpportunityIntegration(updated, prior);

        return updated;
    }

    /**
     * Delete a case
     */
    async deleteCase(id) {
        // Delete related records first
        const exams = await this.getExamsForCase(id);
        for (const exam of exams) {
            await this.db.delete('examsRequested', exam.id);
        }

        const teamMembers = await this.getTeamMembersForCase(id);
        for (const member of teamMembers) {
            await this.db.delete('caseTeamMembers', member.id);
        }

        const contactRoles = await this.getContactRolesForCase(id);
        for (const role of contactRoles) {
            await this.db.delete('caseContactRoles', role.id);
        }

        await this.db.delete('cases', id);
    }

    // ==================== STATUS AUTOMATION (§6.1) ====================

    /**
     * Auto-progress case status based on field changes
     */
    autoProgressStatus(caseRecord, prior) {
        const type = caseRecord.caseType;
        const status = caseRecord.status;

        // Rule 1: TAT request status first set → Actively Onboarding
        if (status === this.STATUSES.PREPARING &&
            caseRecord.tatRequestStatus && !prior.tatRequestStatus) {
            if (type === this.CASE_TYPES.REGISTERED || type === this.CASE_TYPES.TO_BE_REGISTERED) {
                caseRecord.status = this.STATUSES.ACTIVELY_ONBOARDING;
            }
        }

        // Rule 2: Registered - Hire date set, no exams → Actively Transitioning
        if (type === this.CASE_TYPES.REGISTERED &&
            caseRecord.dateOfHireAffiliation && !caseRecord.examsRequested &&
            [this.STATUSES.PREPARING, this.STATUSES.ACTIVELY_ONBOARDING, this.STATUSES.OPEN_EXAM_WINDOW].includes(status)) {
            caseRecord.status = this.STATUSES.ACTIVELY_TRANSITIONING;
        }

        // Rule 3: TBR - Exams + hire date → Open Exam Window
        if (type === this.CASE_TYPES.TO_BE_REGISTERED &&
            caseRecord.examsRequested && caseRecord.dateOfHireAffiliation &&
            [this.STATUSES.PREPARING, this.STATUSES.ACTIVELY_ONBOARDING].includes(status)) {
            const hireDateChanged = caseRecord.dateOfHireAffiliation !== prior.dateOfHireAffiliation;
            const examsChanged = caseRecord.examsRequested !== prior.examsRequested;
            if (hireDateChanged || examsChanged) {
                caseRecord.status = this.STATUSES.OPEN_EXAM_WINDOW;
            }
        }

        // Rule 4: TBR - Hire date set → Transition Complete
        if (type === this.CASE_TYPES.TO_BE_REGISTERED &&
            caseRecord.dateOfHireAffiliation &&
            caseRecord.dateOfHireAffiliation !== prior.dateOfHireAffiliation &&
            ![this.STATUSES.TRANSITION_COMPLETE, this.STATUSES.WITHDRAWN].includes(status)) {
            caseRecord.status = this.STATUSES.TRANSITION_COMPLETE;
        }

        // Rule 5: Non-Registered - Hire date set → Actively Transitioning
        if (type === this.CASE_TYPES.NON_REGISTERED &&
            caseRecord.dateOfHireAffiliation &&
            caseRecord.dateOfHireAffiliation !== prior.dateOfHireAffiliation &&
            [this.STATUSES.PREPARING, this.STATUSES.ACTIVELY_ONBOARDING, this.STATUSES.OPEN_EXAM_WINDOW].includes(status)) {
            caseRecord.status = this.STATUSES.ACTIVELY_TRANSITIONING;
        }
    }

    /**
     * Manually update case status
     */
    async updateCaseStatus(id, newStatus) {
        const caseRecord = await this.getCase(id);
        if (!caseRecord) {
            throw new Error('Case not found');
        }

        const validTransitions = this.VALID_TRANSITIONS[caseRecord.status] || [];
        if (!validTransitions.includes(newStatus)) {
            throw new Error(`Invalid status transition: ${caseRecord.status} → ${newStatus}`);
        }

        return await this.updateCase(id, { status: newStatus });
    }

    // ==================== REVIEW STATUS AUTOMATION (§10) ====================

    /**
     * Stamp review status dates (§10.3)
     */
    stampReviewDates(caseRecord, prior) {
        const today = new Date().toISOString().split('T')[0];

        // Background Review Status
        if (caseRecord.backgroundReviewStatus !== prior.backgroundReviewStatus) {
            if (caseRecord.backgroundReviewStatus) {
                caseRecord.backgroundReviewStatusDate = today;
                if (caseRecord.backgroundReviewStatus === 'Approved') {
                    caseRecord.backgroundApprovalDate = today;
                }
            } else {
                caseRecord.backgroundReviewStatusDate = null;
            }
        }

        // OBA Review Status
        if (caseRecord.obaReviewStatus !== prior.obaReviewStatus) {
            caseRecord.obaReviewStatusDate = caseRecord.obaReviewStatus ? today : null;
        }

        // MRR Status
        if (caseRecord.mrrStatus !== prior.mrrStatus) {
            caseRecord.mrrStatusDate = caseRecord.mrrStatus ? today : null;
        }

        // NRP Form Review Status
        if (caseRecord.nrpFormReviewStatus !== prior.nrpFormReviewStatus) {
            caseRecord.nrpFormReviewStatusDate = caseRecord.nrpFormReviewStatus ? today : null;
        }
    }

    /**
     * Compute derived fields (§10.4)
     */
    computeDerivedFields(caseRecord) {
        // Additional Info Required
        caseRecord.additionalInfoRequired = this.BR_PENDING_SET.includes(caseRecord.backgroundReviewStatus) ? 'Yes' : 'No';

        // State Specific Requirements (simplified - would need config in real impl)
        const homeStatesWithRequirements = ['CA', 'NY', 'TX', 'FL'];
        if (caseRecord.homeState && !homeStatesWithRequirements.includes(caseRecord.homeState)) {
            caseRecord.stateSpecificRequirements = 'Yes';
        } else {
            caseRecord.stateSpecificRequirements = '';
        }
    }

    /**
     * Withdraw all review statuses (§10.9 - stale rule)
     */
    async withdrawReviewStatuses(caseId) {
        const caseRecord = await this.getCase(caseId);
        if (!caseRecord) return;

        const updates = {};

        if (!this.BR_TERMINAL.includes(caseRecord.backgroundReviewStatus)) {
            updates.backgroundReviewStatus = 'Withdrawn';
        }
        if (!this.OBA_TERMINAL.includes(caseRecord.obaReviewStatus)) {
            updates.obaReviewStatus = 'Withdrawn';
        }
        if (!this.MRR_TERMINAL.includes(caseRecord.mrrStatus)) {
            updates.mrrStatus = 'Withdrawn';
        }

        if (Object.keys(updates).length > 0) {
            await this.updateCase(caseId, updates);
        }
    }

    // ==================== OPPORTUNITY INTEGRATION (§9) ====================

    /**
     * Handle opportunity integration after case update
     */
    async handleOpportunityIntegration(caseRecord, prior) {
        if (!caseRecord.opportunityId || typeof opportunityManager === 'undefined') {
            return;
        }

        const opp = await opportunityManager.getOpportunity(caseRecord.opportunityId);
        if (!opp) return;

        // §9.1: First hire date closes opportunity as Joined (non-IS)
        if (caseRecord.dateOfHireAffiliation && !prior.dateOfHireAffiliation) {
            if (opp.recordType !== 'IS' && !opp.isClosed) {
                await opportunityManager.updateOpportunity(opp.id, {
                    stageName: 'Closed - Joined',
                    hireDate: caseRecord.dateOfHireAffiliation,
                    systemChangeGuard: true
                });
            }
        }

        // §9.2: Date back-sync (AR/ISAR/DISAR only)
        if (opp.recordType !== 'IS') {
            const dateUpdates = {};

            if (caseRecord.targetTATDate !== prior.targetTATDate) {
                dateUpdates.targetTATDate = caseRecord.targetTATDate;
            }

            if (caseRecord.dateOfHireAffiliation !== prior.dateOfHireAffiliation) {
                dateUpdates.hireDate = caseRecord.dateOfHireAffiliation;
            }

            if (Object.keys(dateUpdates).length > 0) {
                await opportunityManager.updateOpportunity(opp.id, dateUpdates);
            }
        }

        // §9.5: Update opportunity type mirror if opportunity changed
        if (caseRecord.opportunityId !== prior.opportunityId) {
            caseRecord.opportunityRecordTypeName = opp.recordType;
            await this.db.update('cases', caseRecord);
        }
    }

    // ==================== EXAMS REQUESTED (§13) ====================

    /**
     * Create an exam record
     */
    async createExam(caseId, data) {
        const caseRecord = await this.getCase(caseId);
        if (!caseRecord) {
            throw new Error('Case not found');
        }

        const now = new Date().toISOString();

        const exam = {
            caseId: caseId,
            examType: data.examType,
            examWindowOpenDate: data.examWindowOpenDate || null,
            examDate: data.examDate || null,
            examResult: data.examResult || null,
            attempt: data.attempt || 1,
            examReRequested: data.examReRequested || false,
            examWindowOpen: data.examWindowOpen || false,
            decommission: data.decommission || false,
            details: data.details || '',
            caseRecordTypeName: caseRecord.recordType,
            opportunityRecordTypeName: caseRecord.opportunityRecordTypeName || '',
            createdDate: now,
            lastModifiedDate: now
        };

        const id = await this.db.add('examsRequested', exam);

        // Update case examsRequested text field
        const exams = await this.getExamsForCase(caseId);
        const examTypes = exams.map(e => e.examType).join(', ');
        await this.updateCase(caseId, { examsRequested: examTypes });

        return { ...exam, id };
    }

    /**
     * Get exams for a case
     */
    async getExamsForCase(caseId) {
        return await this.db.getByIndex('examsRequested', 'caseId', caseId);
    }

    /**
     * Update an exam
     */
    async updateExam(examId, updates) {
        const exam = await this.db.get('examsRequested', examId);
        if (!exam) {
            throw new Error('Exam not found');
        }

        const updated = {
            ...exam,
            ...updates,
            lastModifiedDate: new Date().toISOString()
        };

        await this.db.update('examsRequested', updated);
        return updated;
    }

    /**
     * Delete an exam
     */
    async deleteExam(examId) {
        const exam = await this.db.get('examsRequested', examId);
        if (exam) {
            await this.db.delete('examsRequested', examId);

            // Update case examsRequested text field
            const exams = await this.getExamsForCase(exam.caseId);
            const examTypes = exams.map(e => e.examType).join(', ');
            await this.updateCase(exam.caseId, { examsRequested: examTypes });
        }
    }

    // ==================== CASE TEAM (§14) ====================

    /**
     * Add a team member
     */
    async addTeamMember(caseId, userId, role) {
        const caseRecord = await this.getCase(caseId);
        if (!caseRecord) {
            throw new Error('Case not found');
        }

        // Get user info
        let email = '';
        let userName = '';
        if (typeof db !== 'undefined') {
            const user = await db.get('users', userId);
            if (user) {
                email = user.email || '';
                userName = `${user.firstName} ${user.lastName}`;
            }
        }

        const now = new Date().toISOString();

        const member = {
            caseId: caseId,
            userId: userId,
            role: role,
            email: email,
            createdDate: now,
            lastModifiedDate: now
        };

        const id = await this.db.add('caseTeamMembers', member);

        // Denormalize to case field (§14.3)
        await this.denormalizeTeamMember(caseId, role, userName);

        return { ...member, id };
    }

    /**
     * Get team members for a case
     */
    async getTeamMembersForCase(caseId) {
        return await this.db.getByIndex('caseTeamMembers', 'caseId', caseId);
    }

    /**
     * Remove a team member
     */
    async removeTeamMember(memberId) {
        const member = await this.db.get('caseTeamMembers', memberId);
        if (!member) return;

        await this.db.delete('caseTeamMembers', memberId);

        // Clear denormalized field
        await this.denormalizeTeamMember(member.caseId, member.role, '');
    }

    /**
     * Denormalize team member to case field (§14.3)
     */
    async denormalizeTeamMember(caseId, role, userName) {
        const fieldName = this.ROLE_FIELD_MAP[role];
        if (fieldName) {
            const caseRecord = await this.getCase(caseId);
            if (caseRecord) {
                caseRecord[fieldName] = userName;
                caseRecord.lastModifiedDate = new Date().toISOString();
                await this.db.update('cases', caseRecord);
            }
        }
    }

    // ==================== CONTACT ROLES (§14.2) ====================

    /**
     * Add a contact role
     */
    async addContactRole(caseId, contactId, role) {
        const now = new Date().toISOString();

        const contactRole = {
            caseId: caseId,
            contactId: contactId,
            role: role,
            createdDate: now
        };

        const id = await this.db.add('caseContactRoles', contactRole);
        return { ...contactRole, id };
    }

    /**
     * Get contact roles for a case
     */
    async getContactRolesForCase(caseId) {
        return await this.db.getByIndex('caseContactRoles', 'caseId', caseId);
    }

    /**
     * Remove a contact role
     */
    async removeContactRole(roleId) {
        await this.db.delete('caseContactRoles', roleId);
    }

    // ==================== ACCLIMATION HAND-OFF (§15) ====================

    /**
     * Decide Acclimation acceptance
     */
    async decideAcclimation(caseId, accept) {
        const bauReadiness = accept
            ? this.BAU_READINESS.ACCEPTED_BY_ACCLIMATION
            : this.BAU_READINESS.DENIED_ACCLIMATION;

        return await this.updateCase(caseId, { bauReadiness: bauReadiness });
    }

    // ==================== UTILITIES ====================

    /**
     * Get case statistics
     */
    async getCaseStats() {
        const cases = await this.getAllCases();

        const stats = {
            total: cases.length,
            byStatus: {},
            byType: {},
            openCases: 0,
            closedCases: 0
        };

        for (const c of cases) {
            stats.byStatus[c.status] = (stats.byStatus[c.status] || 0) + 1;
            stats.byType[c.caseType] = (stats.byType[c.caseType] || 0) + 1;

            if (this.OPEN_STATUSES.includes(c.status)) {
                stats.openCases++;
            } else {
                stats.closedCases++;
            }
        }

        return stats;
    }

    /**
     * Get status badge class
     */
    getStatusBadgeClass(status) {
        switch (status) {
            case this.STATUSES.PREPARING:
                return 'badge-draft';
            case this.STATUSES.ACTIVELY_ONBOARDING:
            case this.STATUSES.OPEN_EXAM_WINDOW:
                return 'badge-info';
            case this.STATUSES.ACTIVELY_TRANSITIONING:
                return 'badge-active';
            case this.STATUSES.TRANSITION_COMPLETE:
                return 'badge-success';
            case this.STATUSES.WITHDRAWN:
                return 'badge-closed';
            default:
                return 'badge-secondary';
        }
    }

    /**
     * Get review status badge class
     */
    getReviewStatusBadgeClass(status) {
        if (!status) return 'badge-secondary';
        if (status === 'Approved' || status === 'OBA Review Completed' || status === 'Complete') {
            return 'badge-success';
        }
        if (status === 'Denied' || status === 'Rejected') {
            return 'badge-danger';
        }
        if (status === 'Withdrawn') {
            return 'badge-closed';
        }
        if (status.includes('Pending') || status.includes('Waiting')) {
            return 'badge-warning';
        }
        return 'badge-info';
    }

    /**
     * Format date for display
     */
    formatDate(dateStr) {
        if (!dateStr) return '-';
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    /**
     * Check if case is open
     */
    isOpen(caseRecord) {
        return this.OPEN_STATUSES.includes(caseRecord.status);
    }

    /**
     * Check if case is closed
     */
    isClosed(caseRecord) {
        return this.CLOSED_STATUSES.includes(caseRecord.status);
    }
}

// Export for use
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CaseManager;
}
