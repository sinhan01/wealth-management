/**
 * Loan Manager
 * Manages transitional-assistance (TA) loans per the Loan Management Blueprint
 * Handles loan lifecycle, offers, borrowers, backend loans, and distro generation
 */

class LoanManager {
    constructor(database) {
        this.db = database;

        // Loan Types (§4.1)
        this.LOAN_TYPES = {
            AR: 'AR',
            AR_GROUP: 'ARGroup',
            ISAR_DISAR: 'ISARDISAR',
            IS: 'IS',
            AR_BACKEND: 'ARBackend',
            ISAR_DISAR_BACKEND: 'ISARDISARBackend',
            WORKING_CAPITAL: 'WorkingCapital'
        };

        // Loan Subtypes
        this.LOAN_SUBTYPES = {
            AR: 'AR',
            ISAR: 'ISAR',
            DISAR: 'DISAR',
            IS: 'IS'
        };

        // Loan Statuses (§6.1 + Funding Phase §6.2)
        this.LOAN_STATUSES = {
            // Underwriting Phase
            INITIATED: 'Initiated',
            SUBMITTED_TO_UNDERWRITING: 'Submitted To Underwriting',
            UNDERWRITING: 'Underwriting',
            SUBMITTED_FOR_APPROVAL: 'Submitted For Approval',
            APPROVED: 'Approved',
            OFFER_EXTENDED: 'Offer Extended',
            ACCEPTED: 'Accepted',
            // Funding Phase (§6.2)
            AGREEMENT_SUBMITTED_FOR_APPROVAL: 'Agreement Submitted for Approval',
            DOCUMENT_APPROVAL_REJECTED: 'Document Approval Rejected',
            DOCUMENTATION_SENT: 'Documentation Sent',
            DOCUMENTATION_SIGNED: 'Documentation Signed',
            FUNDING_REVIEW: 'Funding Review',
            AMENDMENT_NEEDED: 'Amendment Needed',
            DECLINE_TO_SIGN: 'Decline to Sign',
            DOCUMENTATION_EXPIRED: 'Documentation Expired',
            FUNDED: 'Funded',
            PROCESSED_NO_UPFRONT: 'Processed - No Upfront',
            // Terminal
            EXPIRED: 'Expired',
            DECLINED: 'Declined',
            WITHDRAWN: 'Withdrawn'
        };

        // Offer Types
        this.OFFER_TYPES = {
            UPFRONT: 'Upfront',
            BACKEND: 'Backend',
            WORKING_CAPITAL: 'WorkingCapital'
        };

        // Offer Statuses (including Funding Phase sync statuses)
        this.OFFER_STATUSES = {
            APPROVED: 'Approved',
            OFFER_EXTENDED: 'Offer Extended',
            ACCEPTED: 'Accepted',
            DECLINED: 'Declined',
            WITHDRAWN: 'Withdrawn',
            EXPIRED: 'Expired',
            // Funding Phase sync statuses (§7.3)
            DOCUMENTATION_SENT: 'Documentation Sent',
            DOCUMENTATION_SIGNED: 'Documentation Signed',
            FUNDED: 'Funded',
            PROCESSED_NO_UPFRONT: 'Processed - No Upfront'
        };

        // Funding Loan Types (§5.4)
        this.FUNDING_LOAN_TYPES = {
            STANDARD: 'Standard',
            NO_UPFRONT: 'No Upfront'
        };

        // E-Signature Statuses (§5.5)
        this.ESIGN_STATUSES = {
            NOT_STARTED: 'Not Started',
            SENT: 'Sent',
            VIEWED: 'Viewed',
            SIGNED: 'Signed',
            DECLINED: 'Declined',
            EXPIRED: 'Expired',
            VOIDED: 'Voided'
        };

        // Status Transitions (valid paths including Funding Phase)
        this.VALID_TRANSITIONS = {
            // Underwriting Phase
            'Initiated': ['Submitted To Underwriting', 'Withdrawn'],
            'Submitted To Underwriting': ['Underwriting', 'Withdrawn'],
            'Underwriting': ['Submitted For Approval', 'Withdrawn'],
            'Submitted For Approval': ['Approved', 'Declined', 'Withdrawn'],
            'Approved': ['Offer Extended', 'Withdrawn'],
            'Offer Extended': ['Accepted', 'Expired', 'Declined', 'Withdrawn'],
            // Funding Phase Transitions (§6.3)
            'Accepted': ['Agreement Submitted for Approval', 'Processed - No Upfront'],
            'Agreement Submitted for Approval': ['Documentation Sent', 'Document Approval Rejected'],
            'Document Approval Rejected': ['Agreement Submitted for Approval'],
            'Documentation Sent': ['Documentation Signed', 'Decline to Sign', 'Documentation Expired', 'Amendment Needed'],
            'Documentation Signed': ['Funding Review'],
            'Funding Review': ['Funded', 'Amendment Needed'],
            'Amendment Needed': ['Agreement Submitted for Approval'],
            'Decline to Sign': ['Agreement Submitted for Approval'],
            'Documentation Expired': ['Agreement Submitted for Approval'],
            // Terminal
            'Funded': [],
            'Processed - No Upfront': [],
            'Expired': [],
            'Declined': [],
            'Withdrawn': []
        };

        // Naming sequence tracker
        this.loanSequence = 100000;
        this.offerSequence = 100000;
    }

    /**
     * Initialize sequences from existing data
     */
    async initSequences() {
        try {
            // Check if stores exist first
            if (!this.db.db.objectStoreNames.contains('loans')) return;

            const loans = await this.db.getAll('loans');
            const offers = await this.db.getAll('offers');

            // Find max loan sequence
            loans.forEach(loan => {
                const match = loan.name?.match(/APP-?(\d+)/);
                if (match) {
                    const seq = parseInt(match[1]);
                    if (seq >= this.loanSequence) this.loanSequence = seq + 1;
                }
            });

            // Find max offer sequence
            offers.forEach(offer => {
                const match = offer.name?.match(/OF(\d+)/);
                if (match) {
                    const seq = parseInt(match[1]);
                    if (seq >= this.offerSequence) this.offerSequence = seq + 1;
                }
            });
        } catch (e) {
            console.log('Could not init loan sequences, stores may not exist yet');
        }
    }

    /**
     * Generate loan name per §7.2
     * Upfront: APP-{seq}
     * Distro: APP-{seq} - D{n}
     * Backend: APPBE - {seq} - {n}
     */
    generateLoanName(type, parentSeq = null, distroNum = null, backendNum = null) {
        if (type === 'distro') {
            return `APP-${parentSeq} - D${distroNum}`;
        }
        if (type === 'backend') {
            return `APPBE - ${parentSeq} - ${backendNum}`;
        }
        // Standard upfront loan
        const seq = this.loanSequence++;
        return `APP-${seq}`;
    }

    /**
     * Generate offer name per §7.2
     * Format: OF{loanSeq}-F{offerNum}
     */
    generateOfferName(loanName, offerNum) {
        const match = loanName.match(/APP-?(\d+)/);
        const loanSeq = match ? match[1] : this.offerSequence++;
        return `OF${loanSeq}-F${offerNum}`;
    }

    // ==================== LOAN OPERATIONS ====================

    /**
     * Create a new loan
     * Per blueprint: creates borrower records automatically
     * - Individual loans: 1 borrower for the Prospect
     * - Group loans: borrowers for ALL Prospects under the Group Opportunity
     */
    async createLoan(data, opportunityManager = null) {
        const now = new Date().toISOString();

        // Generate name
        const name = this.generateLoanName('upfront');

        const loan = {
            name,
            loanType: data.loanType || this.LOAN_TYPES.AR,
            loanSubtype: data.loanSubtype || this.LOAN_SUBTYPES.AR,
            status: this.LOAN_STATUSES.INITIATED,
            loanPurpose: data.loanPurpose || 'TA',

            // Relationships
            advisorId: data.advisorId || null,
            opportunityId: data.opportunityId || null,
            parentLoanId: data.parentLoanId || null,
            ownerId: data.ownerId || null,

            // Financial fields
            highestTAAmount: data.highestTAAmount || 0,
            fundingAmount: data.fundingAmount || 0,
            termYears: data.termYears || 9,
            interestRate: data.interestRate || 0,

            // Dates
            offerExtendedDate: null,
            offerExpirationDate: null,
            acceptedDate: null,
            fundedDate: null,

            // Expiration
            expirationLogic: data.expirationLogic || 'Auto',
            daysUntilExpiration: data.daysUntilExpiration || 30,

            // Group fields
            noOfAdvisors: data.noOfAdvisors || 1,
            groupBreakOutMethod: data.groupBreakOutMethod || null,

            // Flags
            systemChangeGuard: false,
            acceptFlag: false,

            // Metadata
            createdDate: now,
            lastModifiedDate: now
        };

        const id = await this.db.add('loans', loan);
        const createdLoan = { ...loan, id };

        // Per blueprint: Create borrower records automatically
        if (loan.loanType === this.LOAN_TYPES.AR_GROUP) {
            // GROUP LOAN: Automatically create borrowers for all Prospects under the Group Opportunity
            console.log(`[Group Loan] Attempting to create borrowers for loan ${loan.name}`);
            console.log(`  - opportunityId: ${loan.opportunityId}`);
            console.log(`  - opportunityManager provided: ${!!opportunityManager}`);

            if (!loan.opportunityId) {
                console.warn(`⚠️ No opportunityId provided for group loan ${loan.name}. Cannot create borrowers automatically.`);
            } else if (!opportunityManager) {
                console.warn(`⚠️ No opportunityManager provided for group loan ${loan.name}. Cannot create borrowers automatically.`);
                console.warn(`   HINT: Pass opportunityManager as 2nd parameter: createLoan(data, opportunityManager)`);
            } else {
                try {
                    // Get all child opportunities for this group opportunity
                    console.log(`  - Fetching child opportunities for group opportunity: ${loan.opportunityId}`);
                    const childOpportunities = await opportunityManager.getChildOpportunities(loan.opportunityId);

                    console.log(`  - Found ${childOpportunities?.length || 0} child opportunities`);

                    if (childOpportunities && childOpportunities.length > 0) {
                        console.log(`✓ Creating borrowers for ${childOpportunities.length} prospects in group loan ${loan.name}`);

                        // Calculate equal splits initially (can be adjusted later in AUM/GDC split editor)
                        const equalSplit = Math.round(100 / childOpportunities.length * 100) / 100;
                        let borrowersCreated = 0;

                        for (let i = 0; i < childOpportunities.length; i++) {
                            const childOpp = childOpportunities[i];
                            console.log(`  Processing child opportunity ${i + 1}:`, {
                                id: childOpp.id,
                                name: childOpp.name,
                                account: childOpp.account
                            });

                            if (childOpp.account) {
                                // Get account details for prior firm info
                                const account = await opportunityManager.getAccount(childOpp.account);
                                console.log(`    - Account found:`, account ? `${account.firstName} ${account.lastName}` : 'NOT FOUND');

                                await this.createBorrowerForLoan(id, {
                                    advisorId: childOpp.account,
                                    priorFirm: account?.firmCRD || account?.currentFirm || '',
                                    priorFirmType: account?.firmType || '',
                                    // Start with equal splits (can be adjusted in AUM/GDC split editor)
                                    splitOfTotalAUM: equalSplit,
                                    splitOfTotalGDC: equalSplit,
                                    subLoanSplit: equalSplit,
                                    backendSplit: equalSplit,
                                    repayableSplit: equalSplit,
                                    // Product mix from opportunity/account
                                    aumAttributable: childOpp.unverifiedAUM || 0,
                                    advisory: 0 // Will be set later during underwriting
                                });

                                borrowersCreated++;
                                console.log(`    ✓ Created borrower ${borrowersCreated} for advisor: ${account?.firstName} ${account?.lastName}`);
                            } else {
                                console.warn(`    ⚠️ Child opportunity ${childOpp.id || i + 1} has no account field. Skipping.`);
                            }
                        }

                        // Update loan's noOfAdvisors count
                        await this.updateLoan(id, { noOfAdvisors: borrowersCreated });
                        console.log(`✓ Group loan ${loan.name}: Created ${borrowersCreated} borrowers, updated noOfAdvisors`);
                    } else {
                        console.warn(`⚠️ No child opportunities found for group opportunity ${loan.opportunityId}`);
                        console.warn(`   The group opportunity might not have any child opportunities linked to it.`);
                    }
                } catch (error) {
                    console.error(`❌ Error creating borrowers for group loan ${loan.name}:`, error);
                    console.error('   Stack trace:', error.stack);
                    // Don't fail loan creation if borrower creation fails
                }
            }
        } else if (loan.advisorId) {
            // INDIVIDUAL LOAN: Create single borrower for the Prospect
            await this.createBorrowerForLoan(id, {
                advisorId: loan.advisorId,
                priorFirm: data.priorFirm || null,
                priorFirmType: data.priorFirmType || null,
                // Individual loans get 100% splits
                splitOfTotalAUM: 100,
                splitOfTotalGDC: 100,
                subLoanSplit: 100,
                backendSplit: 100,
                repayableSplit: 100
            });
        }

        return createdLoan;
    }

    /**
     * Create a distro loan for group loan
     * Per blueprint §9.5: Creates loan AND borrower record for each distro
     */
    async createDistroLoan(parentLoan, borrower, distroNum) {
        const now = new Date().toISOString();
        const parentMatch = parentLoan.name.match(/APP-?(\d+)/);
        const parentSeq = parentMatch ? parentMatch[1] : '000000';

        const distro = {
            name: this.generateLoanName('distro', parentSeq, distroNum),
            loanType: parentLoan.loanType === this.LOAN_TYPES.AR_GROUP ? this.LOAN_TYPES.AR : parentLoan.loanType,
            loanSubtype: parentLoan.loanSubtype,
            status: this.LOAN_STATUSES.ACCEPTED,
            loanPurpose: 'TA',

            // Link to parent and borrower
            advisorId: borrower.advisorId,
            opportunityId: parentLoan.opportunityId,
            parentLoanId: parentLoan.id,
            ownerId: parentLoan.ownerId,

            // Financial - calculated from borrower split
            highestTAAmount: borrower.acceptedUpfrontTA || 0,
            fundingAmount: borrower.acceptedUpfrontTA || 0,
            termYears: parentLoan.termYears,
            interestRate: parentLoan.interestRate,

            // Dates
            acceptedDate: now,

            // Flags
            isDistro: true,

            createdDate: now,
            lastModifiedDate: now
        };

        const id = await this.db.add('loans', distro);
        const createdDistro = { ...distro, id };

        // Per blueprint §9.5: Create borrower record for the distro loan
        // This borrower record is for the distro loan itself (not the parent group loan)
        await this.createBorrowerForLoan(id, {
            advisorId: borrower.advisorId,
            priorFirm: borrower.priorFirm,
            priorFirmType: borrower.priorFirmType,
            // Distro gets 100% splits since it's for a single advisor
            splitOfTotalAUM: 100,
            splitOfTotalGDC: 100,
            subLoanSplit: 100,
            backendSplit: 100,
            repayableSplit: 100,
            // Copy accepted amounts from parent borrower
            acceptedUpfrontTA: borrower.acceptedUpfrontTA || 0,
            acceptedWorkingCapital: borrower.acceptedWorkingCapital || 0,
            // Copy product mix if available
            aumAttributable: borrower.aumAttributable || 0,
            advisory: borrower.advisory || 0
        });

        return createdDistro;
    }

    /**
     * Create backend loan tranches (§11)
     * Generated when lookbackPeriods > 0
     */
    async createBackendLoans(parentLoan, offer, hireDate) {
        const backends = [];
        const lookbackPeriods = offer.lookbackPeriods || 0;
        const lookbackMonths = offer.lookbackPeriod || 12; // months per period

        if (lookbackPeriods <= 0) return backends;

        const parentMatch = parentLoan.name.match(/APP-?(\d+)/);
        const parentSeq = parentMatch ? parentMatch[1] : '000000';

        for (let k = 1; k <= lookbackPeriods; k++) {
            // Backend date = end of month of (hireDate + k × lookbackMonths)
            const backendDate = this.calculateBackendDate(hireDate, k, lookbackMonths);

            const backend = {
                name: this.generateLoanName('backend', parentSeq, null, k),
                loanType: parentLoan.loanSubtype === 'AR' ? this.LOAN_TYPES.AR_BACKEND : this.LOAN_TYPES.ISAR_DISAR_BACKEND,
                loanSubtype: parentLoan.loanSubtype,
                status: this.LOAN_STATUSES.INITIATED,
                loanPurpose: 'Backend TA',

                // Links
                advisorId: parentLoan.advisorId,
                opportunityId: parentLoan.opportunityId,
                parentLoanId: parentLoan.id,
                ownerId: parentLoan.ownerId,

                // Backend specific
                backendNumber: k,
                backendDate: backendDate,
                lookbackPeriod: lookbackMonths,
                backendBps: offer.backendBps || 0,
                backendHurdle: offer.backendHurdle || 0,

                // Financial
                termYears: parentLoan.termYears,
                interestRate: parentLoan.interestRate,

                isBackend: true,
                createdDate: new Date().toISOString(),
                lastModifiedDate: new Date().toISOString()
            };

            const id = await this.db.add('loans', backend);
            backends.push({ ...backend, id });
        }

        return backends;
    }

    /**
     * Calculate backend date (end of month of hireDate + k × months)
     */
    calculateBackendDate(hireDate, k, months) {
        const date = new Date(hireDate);
        date.setMonth(date.getMonth() + (k * months));
        // Set to end of month
        date.setMonth(date.getMonth() + 1);
        date.setDate(0);
        return date.toISOString().split('T')[0];
    }

    /**
     * Get loan by ID
     */
    async getLoan(id) {
        return await this.db.get('loans', id);
    }

    /**
     * Get all loans
     */
    async getAllLoans() {
        return await this.db.getAll('loans');
    }

    /**
     * Get loans by status
     */
    async getLoansByStatus(status) {
        return await this.db.getByIndex('loans', 'status', status);
    }

    /**
     * Get loans for opportunity
     */
    async getLoansForOpportunity(opportunityId) {
        return await this.db.getByIndex('loans', 'opportunityId', opportunityId);
    }

    /**
     * Get child loans (distros or backends)
     */
    async getChildLoans(parentLoanId) {
        return await this.db.getByIndex('loans', 'parentLoanId', parentLoanId);
    }

    /**
     * Update loan
     */
    async updateLoan(id, updates) {
        const loan = await this.getLoan(id);
        if (!loan) throw new Error('Loan not found');

        const updated = {
            ...loan,
            ...updates,
            lastModifiedDate: new Date().toISOString()
        };

        await this.db.update('loans', updated);
        return updated;
    }

    /**
     * Update loan status with validation
     */
    async updateLoanStatus(id, newStatus) {
        const loan = await this.getLoan(id);
        if (!loan) throw new Error('Loan not found');

        // Validate transition
        const validNext = this.VALID_TRANSITIONS[loan.status] || [];
        if (!validNext.includes(newStatus)) {
            throw new Error(`Invalid status transition: ${loan.status} → ${newStatus}`);
        }

        return await this.updateLoan(id, { status: newStatus });
    }

    /**
     * Delete loan
     */
    async deleteLoan(id) {
        await this.db.delete('loans', id);
    }

    // ==================== OFFER OPERATIONS ====================

    /**
     * Create offer for a loan
     */
    async createOffer(loanId, data) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        // Count existing offers for this loan
        const existingOffers = await this.getOffersForLoan(loanId);
        const offerNum = existingOffers.length + 1;

        const now = new Date().toISOString();

        const offer = {
            name: this.generateOfferName(loan.name, offerNum),
            loanId,
            offerType: data.offerType || this.OFFER_TYPES.UPFRONT,
            status: this.OFFER_STATUSES.APPROVED,

            // Financial
            approvedAmount: data.approvedAmount || 0,
            acceptedAmount: data.acceptedAmount || null,
            loanTerm: data.loanTerm || loan.termYears,
            interestRate: data.interestRate || loan.interestRate,

            // Backend fields
            lookbackPeriods: data.lookbackPeriods || 0,
            lookbackPeriod: data.lookbackPeriod || 12,
            backendDate: data.backendDate || null,
            backendBps: data.backendBps || 0,
            backendHurdle: data.backendHurdle || 0,

            // Working capital
            workingCapitalAmount: data.workingCapitalAmount || 0,

            createdDate: now,
            lastModifiedDate: now
        };

        const id = await this.db.add('offers', offer);
        return { ...offer, id };
    }

    /**
     * Get offer by ID
     */
    async getOffer(id) {
        return await this.db.get('offers', id);
    }

    /**
     * Get all offers for a loan
     */
    async getOffersForLoan(loanId) {
        return await this.db.getByIndex('offers', 'loanId', loanId);
    }

    /**
     * Get all offers
     */
    async getAllOffers() {
        return await this.db.getAll('offers');
    }

    /**
     * Update offer
     */
    async updateOffer(id, updates) {
        const offer = await this.getOffer(id);
        if (!offer) throw new Error('Offer not found');

        const updated = {
            ...offer,
            ...updates,
            lastModifiedDate: new Date().toISOString()
        };

        await this.db.update('offers', updated);
        return updated;
    }

    /**
     * Extend offer (§9.1)
     * Sets this offer to Extended, demotes any other Extended offers to Approved
     */
    async extendOffer(offerId) {
        const offer = await this.getOffer(offerId);
        if (!offer) throw new Error('Offer not found');

        const loan = await this.getLoan(offer.loanId);
        if (!loan) throw new Error('Loan not found');

        // Demote any currently extended offers for this loan
        const loanOffers = await this.getOffersForLoan(offer.loanId);
        for (const o of loanOffers) {
            if (o.status === this.OFFER_STATUSES.OFFER_EXTENDED && o.id !== offerId) {
                await this.updateOffer(o.id, { status: this.OFFER_STATUSES.APPROVED });
            }
        }

        // Extend this offer
        const now = new Date();
        const expirationDate = new Date(now);
        expirationDate.setDate(expirationDate.getDate() + (loan.daysUntilExpiration || 30));

        await this.updateOffer(offerId, {
            status: this.OFFER_STATUSES.OFFER_EXTENDED,
            extendedDate: now.toISOString(),
            expirationDate: expirationDate.toISOString()
        });

        // Update loan status to Offer Extended
        await this.updateLoan(loan.id, {
            status: this.LOAN_STATUSES.OFFER_EXTENDED,
            offerExtendedDate: now.toISOString(),
            offerExpirationDate: expirationDate.toISOString()
        });

        return await this.getOffer(offerId);
    }

    /**
     * Accept offer (§9.2)
     * Validates opportunity stage gate, accepts offer, generates backends/distros
     */
    async acceptOffer(offerId, opportunityManager, acceptData = {}) {
        const offer = await this.getOffer(offerId);
        if (!offer) throw new Error('Offer not found');

        const loan = await this.getLoan(offer.loanId);
        if (!loan) throw new Error('Loan not found');

        // Stage gate validation (§22) - IS exempt
        if (loan.opportunityId && loan.loanSubtype !== 'IS') {
            const opp = await opportunityManager.getOpportunity(loan.opportunityId);
            if (opp && opp.stageName !== 'Closed - Joined') {
                throw new Error('Opportunity must be at "Closed - Joined" stage before accepting loan');
            }
        }

        const now = new Date().toISOString();

        // Accept the offer
        await this.updateOffer(offerId, {
            status: this.OFFER_STATUSES.ACCEPTED,
            acceptedAmount: acceptData.acceptedAmount || offer.approvedAmount,
            acceptedDate: now
        });

        // Update loan status
        await this.updateLoan(loan.id, {
            status: this.LOAN_STATUSES.ACCEPTED,
            acceptedDate: now,
            acceptFlag: true,
            fundingAmount: acceptData.acceptedAmount || offer.approvedAmount
        });

        // Generate backend loans if lookbackPeriods > 0
        let backends = [];
        if (offer.lookbackPeriods > 0 && acceptData.hireDate) {
            backends = await this.createBackendLoans(loan, offer, acceptData.hireDate);
        }

        // Generate distro loans for group loans (§9.5)
        // Each distro loan will have its own borrower record created by createDistroLoan
        let distros = [];
        if (loan.loanType === this.LOAN_TYPES.AR_GROUP && acceptData.borrowerSplits) {
            const borrowers = await this.getBorrowersForLoan(loan.id);
            for (let i = 0; i < borrowers.length; i++) {
                const borrower = borrowers[i];
                const split = acceptData.borrowerSplits.find(s => s.borrowerId === borrower.id);
                if (split) {
                    // Update the parent group loan's borrower with accepted amounts
                    borrower.acceptedUpfrontTA = split.acceptedUpfrontTA;
                    borrower.acceptedWorkingCapital = split.acceptedWorkingCapital;
                    await this.updateBorrower(borrower.id, borrower);
                }
                // Create distro loan - this will also create its borrower record
                const distro = await this.createDistroLoan(loan, borrower, i + 1);
                distros.push(distro);
            }
        }

        return {
            offer: await this.getOffer(offerId),
            loan: await this.getLoan(loan.id),
            backends,
            distros
        };
    }

    /**
     * Decline offer
     */
    async declineOffer(offerId) {
        const offer = await this.getOffer(offerId);
        if (!offer) throw new Error('Offer not found');

        await this.updateOffer(offerId, {
            status: this.OFFER_STATUSES.DECLINED,
            declinedDate: new Date().toISOString()
        });

        // Check if all offers for this loan are now declined
        const loanOffers = await this.getOffersForLoan(offer.loanId);
        const allDeclined = loanOffers.every(o =>
            o.status === this.OFFER_STATUSES.DECLINED ||
            o.status === this.OFFER_STATUSES.EXPIRED ||
            o.status === this.OFFER_STATUSES.WITHDRAWN
        );

        if (allDeclined) {
            await this.updateLoan(offer.loanId, { status: this.LOAN_STATUSES.DECLINED });
        }

        return await this.getOffer(offerId);
    }

    /**
     * Delete offer
     */
    async deleteOffer(id) {
        await this.db.delete('offers', id);
    }

    // ==================== BORROWER OPERATIONS ====================

    /**
     * Create borrower record for a loan (helper method)
     * Used by both individual loan creation and distro generation
     */
    async createBorrowerForLoan(loanId, data) {
        const now = new Date().toISOString();

        const borrower = {
            loanId,
            advisorId: data.advisorId,
            priorFirm: data.priorFirm || '',
            priorFirmType: data.priorFirmType || '',

            // Splits
            splitOfTotalAUM: data.splitOfTotalAUM || 0,
            splitOfTotalGDC: data.splitOfTotalGDC || 0,

            // Accepted amounts (set during acceptance)
            acceptedUpfrontTA: data.acceptedUpfrontTA || 0,
            acceptedWorkingCapital: data.acceptedWorkingCapital || 0,

            // Additional splits
            subLoanSplit: data.subLoanSplit || 0,
            backendSplit: data.backendSplit || 0,
            repayableSplit: data.repayableSplit || 0,

            // Product mix (for group borrowers)
            aumAttributable: data.aumAttributable || 0,
            advisory: data.advisory || 0,

            createdDate: now,
            lastModifiedDate: now
        };

        const id = await this.db.add('borrowers', borrower);
        return { ...borrower, id };
    }

    /**
     * Add borrower to group loan
     * This is used during group loan setup to add advisors
     */
    async addBorrower(loanId, data) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');
        if (loan.loanType !== this.LOAN_TYPES.AR_GROUP) {
            throw new Error('Borrowers can only be added to group loans');
        }

        // Use the helper method to create the borrower
        const borrower = await this.createBorrowerForLoan(loanId, data);

        // Update loan's noOfAdvisors
        const borrowers = await this.getBorrowersForLoan(loanId);
        await this.updateLoan(loanId, { noOfAdvisors: borrowers.length });

        return borrower;
    }

    /**
     * Get borrower by ID
     */
    async getBorrower(id) {
        return await this.db.get('borrowers', id);
    }

    /**
     * Get all borrowers for a loan
     */
    async getBorrowersForLoan(loanId) {
        return await this.db.getByIndex('borrowers', 'loanId', loanId);
    }

    /**
     * Update borrower
     */
    async updateBorrower(id, updates) {
        const borrower = await this.getBorrower(id);
        if (!borrower) throw new Error('Borrower not found');

        const updated = {
            ...borrower,
            ...updates,
            lastModifiedDate: new Date().toISOString()
        };

        await this.db.update('borrowers', updated);
        return updated;
    }

    /**
     * Delete borrower
     */
    async deleteBorrower(id) {
        const borrower = await this.getBorrower(id);
        if (!borrower) throw new Error('Borrower not found');

        await this.db.delete('borrowers', id);

        // Update loan's noOfAdvisors
        const borrowers = await this.getBorrowersForLoan(borrower.loanId);
        await this.updateLoan(borrower.loanId, { noOfAdvisors: borrowers.length });
    }

    // ==================== EXPIRATION HANDLING ====================

    /**
     * Check and expire overdue offers (§10)
     */
    async processExpirations() {
        const now = new Date();
        const loans = await this.getLoansByStatus(this.LOAN_STATUSES.OFFER_EXTENDED);

        for (const loan of loans) {
            if (loan.expirationLogic === 'Auto' && loan.offerExpirationDate) {
                const expDate = new Date(loan.offerExpirationDate);
                if (now > expDate) {
                    // Expire the extended offer
                    const offers = await this.getOffersForLoan(loan.id);
                    const extendedOffer = offers.find(o => o.status === this.OFFER_STATUSES.OFFER_EXTENDED);
                    if (extendedOffer) {
                        await this.updateOffer(extendedOffer.id, {
                            status: this.OFFER_STATUSES.EXPIRED,
                            expiredDate: now.toISOString()
                        });
                    }

                    // Update loan status
                    await this.updateLoan(loan.id, { status: this.LOAN_STATUSES.EXPIRED });
                }
            }
        }
    }

    // ==================== FUNDING OPERATIONS (§7) ====================

    /**
     * Submit agreement for approval (§7.1)
     * Moves loan from Accepted to Agreement Submitted for Approval
     * Or from correction state (Amendment Needed, Decline to Sign, etc.)
     */
    async submitAgreementForApproval(loanId, agreementData = {}) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        const validFrom = ['Accepted', 'Amendment Needed', 'Decline to Sign', 'Documentation Expired', 'Document Approval Rejected'];
        if (!validFrom.includes(loan.status)) {
            throw new Error(`Cannot submit agreement from status: ${loan.status}`);
        }

        const now = new Date().toISOString();

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.AGREEMENT_SUBMITTED_FOR_APPROVAL,
            fundingLoanType: agreementData.fundingLoanType || this.FUNDING_LOAN_TYPES.STANDARD,
            fundingTemplate: agreementData.fundingTemplate || null,
            disbursementMemo: agreementData.disbursementMemo || null,
            verifiedBankAddress: agreementData.verifiedBankAddress || null,
            agreementSubmittedDate: now
        });

        return await this.getLoan(loanId);
    }

    /**
     * Send agreement for e-signature (§7.2)
     * Moves loan from Agreement Submitted for Approval to Documentation Sent
     * Also syncs offer status per §7.3
     */
    async sendAgreement(loanId) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.AGREEMENT_SUBMITTED_FOR_APPROVAL) {
            throw new Error('Agreement must be submitted for approval before sending');
        }

        const now = new Date().toISOString();

        // Update loan
        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.DOCUMENTATION_SENT,
            documentationSentDate: now,
            fundingInitiatedDate: loan.fundingInitiatedDate || now,
            eSignatureStatus: this.ESIGN_STATUSES.SENT,
            eSignatureSentDate: now
        });

        // Sync offer status (§7.3)
        await this.syncOfferStatusForFunding(loanId, this.OFFER_STATUSES.DOCUMENTATION_SENT);

        return await this.getLoan(loanId);
    }

    /**
     * Reject document approval (§7.4)
     * Moves loan from Agreement Submitted for Approval to Document Approval Rejected
     */
    async rejectDocumentApproval(loanId, reason = '') {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.AGREEMENT_SUBMITTED_FOR_APPROVAL) {
            throw new Error('Can only reject documents in Agreement Submitted for Approval status');
        }

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.DOCUMENT_APPROVAL_REJECTED,
            documentRejectionReason: reason,
            documentRejectionDate: new Date().toISOString()
        });

        return await this.getLoan(loanId);
    }

    /**
     * Record e-signature completion (§7.5)
     * Moves loan from Documentation Sent to Documentation Signed
     */
    async recordSignature(loanId) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.DOCUMENTATION_SENT) {
            throw new Error('Documentation must be sent before recording signature');
        }

        const now = new Date().toISOString();

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.DOCUMENTATION_SIGNED,
            eSignatureStatus: this.ESIGN_STATUSES.SIGNED,
            eSignatureSignedDate: now,
            documentationSignedDate: now
        });

        // Sync offer status
        await this.syncOfferStatusForFunding(loanId, this.OFFER_STATUSES.DOCUMENTATION_SIGNED);

        return await this.getLoan(loanId);
    }

    /**
     * Move to funding review (§7.6)
     * Moves loan from Documentation Signed to Funding Review
     */
    async moveToFundingReview(loanId) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.DOCUMENTATION_SIGNED) {
            throw new Error('Documentation must be signed before funding review');
        }

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.FUNDING_REVIEW,
            fundingReviewStartDate: new Date().toISOString()
        });

        return await this.getLoan(loanId);
    }

    /**
     * Request agreement amendment (§7.7)
     * Moves loan from Documentation Sent or Funding Review to Amendment Needed
     */
    async requestAmendment(loanId, reason = '') {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        const validFrom = ['Documentation Sent', 'Funding Review'];
        if (!validFrom.includes(loan.status)) {
            throw new Error(`Cannot request amendment from status: ${loan.status}`);
        }

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.AMENDMENT_NEEDED,
            amendmentReason: reason,
            amendmentRequestedDate: new Date().toISOString(),
            // Void existing e-signature
            eSignatureStatus: this.ESIGN_STATUSES.VOIDED
        });

        return await this.getLoan(loanId);
    }

    /**
     * Flag incorrect terms (§7.8)
     * Similar to amendment but specific reason
     */
    async flagIncorrectTerms(loanId, termsDescription = '') {
        return await this.requestAmendment(loanId, `Incorrect Terms: ${termsDescription}`);
    }

    /**
     * Record decline to sign (§7.9)
     * Moves loan from Documentation Sent to Decline to Sign
     */
    async recordDeclineToSign(loanId, reason = '') {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.DOCUMENTATION_SENT) {
            throw new Error('Can only record decline to sign when documentation is sent');
        }

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.DECLINE_TO_SIGN,
            declineToSignReason: reason,
            declineToSignDate: new Date().toISOString(),
            eSignatureStatus: this.ESIGN_STATUSES.DECLINED
        });

        return await this.getLoan(loanId);
    }

    /**
     * Record documentation expiration (§7.10)
     * Moves loan from Documentation Sent to Documentation Expired
     */
    async recordDocumentationExpired(loanId) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.DOCUMENTATION_SENT) {
            throw new Error('Can only expire documentation that is sent');
        }

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.DOCUMENTATION_EXPIRED,
            documentationExpiredDate: new Date().toISOString(),
            eSignatureStatus: this.ESIGN_STATUSES.EXPIRED
        });

        return await this.getLoan(loanId);
    }

    /**
     * Reject funding review (§7.11)
     * Returns loan to Amendment Needed from Funding Review
     */
    async rejectFundingReview(loanId, reason = '') {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.FUNDING_REVIEW) {
            throw new Error('Can only reject from Funding Review status');
        }

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.AMENDMENT_NEEDED,
            fundingReviewRejectionReason: reason,
            fundingReviewRejectionDate: new Date().toISOString()
        });

        return await this.getLoan(loanId);
    }

    /**
     * Approve funding (§7.12)
     * Final approval - moves loan to Funded status
     * Triggers creation in servicing platform (simulated)
     */
    async approveFunding(loanId, approvalData = {}) {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.FUNDING_REVIEW) {
            throw new Error('Loan must be in Funding Review to approve');
        }

        const now = new Date().toISOString();

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.FUNDED,
            fundedDate: now,
            fundingApprovalDate: now,
            fundingApprover: approvalData.approverId || null,
            servicingLoanId: approvalData.servicingLoanId || `SL-${loan.name}`,
            servicingPlatformSyncDate: now
        });

        // Sync offer status to Funded
        await this.syncOfferStatusForFunding(loanId, this.OFFER_STATUSES.FUNDED);

        // Fire partner event for DISAR (§9.7 of funding blueprint)
        if (loan.loanSubtype === 'DISAR') {
            console.log(`Partner Event: DISAR loan ${loan.name} funded - trigger Step 9.7`);
        }

        return await this.getLoan(loanId);
    }

    /**
     * Process as No Upfront (§7.13)
     * For loans with no upfront funding (backend only)
     */
    async processNoUpfront(loanId, reason = '') {
        const loan = await this.getLoan(loanId);
        if (!loan) throw new Error('Loan not found');

        if (loan.status !== this.LOAN_STATUSES.ACCEPTED) {
            throw new Error('Can only process as No Upfront from Accepted status');
        }

        const now = new Date().toISOString();

        await this.updateLoan(loanId, {
            status: this.LOAN_STATUSES.PROCESSED_NO_UPFRONT,
            fundingLoanType: this.FUNDING_LOAN_TYPES.NO_UPFRONT,
            processedNoUpfrontDate: now,
            noUpfrontReason: reason
        });

        // Sync offer status
        await this.syncOfferStatusForFunding(loanId, this.OFFER_STATUSES.PROCESSED_NO_UPFRONT);

        return await this.getLoan(loanId);
    }

    /**
     * Sync offer status during funding phase (§7.3)
     * Updates the accepted offer to match loan funding status
     */
    async syncOfferStatusForFunding(loanId, newStatus) {
        const offers = await this.getOffersForLoan(loanId);
        const acceptedOffer = offers.find(o => o.status === this.OFFER_STATUSES.ACCEPTED ||
            o.status === this.OFFER_STATUSES.DOCUMENTATION_SENT ||
            o.status === this.OFFER_STATUSES.DOCUMENTATION_SIGNED);

        if (acceptedOffer) {
            await this.updateOffer(acceptedOffer.id, {
                status: newStatus,
                lastFundingSyncDate: new Date().toISOString()
            });
        }
    }

    /**
     * Get loans in funding phase
     */
    async getLoansInFundingPhase() {
        const fundingStatuses = [
            this.LOAN_STATUSES.ACCEPTED,
            this.LOAN_STATUSES.AGREEMENT_SUBMITTED_FOR_APPROVAL,
            this.LOAN_STATUSES.DOCUMENT_APPROVAL_REJECTED,
            this.LOAN_STATUSES.DOCUMENTATION_SENT,
            this.LOAN_STATUSES.DOCUMENTATION_SIGNED,
            this.LOAN_STATUSES.FUNDING_REVIEW,
            this.LOAN_STATUSES.AMENDMENT_NEEDED,
            this.LOAN_STATUSES.DECLINE_TO_SIGN,
            this.LOAN_STATUSES.DOCUMENTATION_EXPIRED
        ];

        const allLoans = await this.getAllLoans();
        return allLoans.filter(loan => fundingStatuses.includes(loan.status));
    }

    /**
     * Get funding pipeline summary
     */
    async getFundingPipelineStats() {
        const loans = await this.getLoansInFundingPhase();
        const stats = {
            total: loans.length,
            byStatus: {},
            totalFundingAmount: 0,
            needsAttention: []
        };

        loans.forEach(loan => {
            stats.byStatus[loan.status] = (stats.byStatus[loan.status] || 0) + 1;
            stats.totalFundingAmount += loan.fundingAmount || 0;

            // Flag items needing attention
            if (['Amendment Needed', 'Decline to Sign', 'Documentation Expired', 'Document Approval Rejected'].includes(loan.status)) {
                stats.needsAttention.push(loan);
            }
        });

        return stats;
    }

    // ==================== UTILITY METHODS ====================

    /**
     * Get loan summary stats
     */
    async getLoanStats() {
        const loans = await this.getAllLoans();
        const stats = {
            total: loans.length,
            byStatus: {},
            byType: {},
            totalFundingAmount: 0
        };

        loans.forEach(loan => {
            // By status
            stats.byStatus[loan.status] = (stats.byStatus[loan.status] || 0) + 1;

            // By type
            stats.byType[loan.loanType] = (stats.byType[loan.loanType] || 0) + 1;

            // Total funding
            if (loan.status === this.LOAN_STATUSES.FUNDED) {
                stats.totalFundingAmount += loan.fundingAmount || 0;
            }
        });

        return stats;
    }

    /**
     * Format currency
     */
    formatCurrency(amount) {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(amount || 0);
    }

    /**
     * Get status badge class
     */
    getStatusBadgeClass(status) {
        const statusClasses = {
            // Underwriting Phase
            'Initiated': 'badge-draft',
            'Submitted To Underwriting': 'badge-info',
            'Underwriting': 'badge-info',
            'Submitted For Approval': 'badge-info',
            'Approved': 'badge-active',
            'Offer Extended': 'badge-active',
            'Accepted': 'badge-success',
            // Funding Phase
            'Agreement Submitted for Approval': 'badge-info',
            'Document Approval Rejected': 'badge-warning',
            'Documentation Sent': 'badge-active',
            'Documentation Signed': 'badge-success',
            'Funding Review': 'badge-info',
            'Amendment Needed': 'badge-warning',
            'Decline to Sign': 'badge-warning',
            'Documentation Expired': 'badge-warning',
            'Funded': 'badge-success',
            'Processed - No Upfront': 'badge-success',
            // Terminal
            'Expired': 'badge-closed',
            'Declined': 'badge-closed',
            'Withdrawn': 'badge-closed'
        };
        return statusClasses[status] || 'badge-default';
    }

    /**
     * Get funding phase for display grouping
     */
    getFundingPhase(status) {
        const phases = {
            'Accepted': 'Ready for Funding',
            'Agreement Submitted for Approval': 'Agreement Review',
            'Document Approval Rejected': 'Agreement Review',
            'Documentation Sent': 'Awaiting Signature',
            'Documentation Signed': 'Signed',
            'Funding Review': 'Final Review',
            'Amendment Needed': 'Corrections',
            'Decline to Sign': 'Corrections',
            'Documentation Expired': 'Corrections',
            'Funded': 'Complete',
            'Processed - No Upfront': 'Complete'
        };
        return phases[status] || 'Other';
    }

    /**
     * Check if loan is in funding phase
     */
    isInFundingPhase(loan) {
        const fundingStatuses = [
            'Accepted', 'Agreement Submitted for Approval', 'Document Approval Rejected',
            'Documentation Sent', 'Documentation Signed', 'Funding Review',
            'Amendment Needed', 'Decline to Sign', 'Documentation Expired'
        ];
        return fundingStatuses.includes(loan.status);
    }
}
