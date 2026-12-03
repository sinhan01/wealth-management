/**
 * Test Data Generation
 * Creates sample data for testing the application
 */

async function loadTestData() {
    // Check if data already exists
    const existingProspects = await db.getAll('personAccounts');
    const existingCampaigns = await db.getAll('campaigns');

    let message = 'This will load test data into the database.';
    if (existingProspects.length > 0 || existingCampaigns.length > 0) {
        message = `⚠️ You currently have ${existingProspects.length} prospects and ${existingCampaigns.length} campaigns.\n\nThis will DELETE all existing data and load fresh test data.\n\nContinue?`;
    }

    if (!confirm(message)) return;

    // Seeding writes records directly; background rules (cadence, auto case
    // creation, group propagation) must not fire while it runs.
    db.hooksSuspended++;
    try {
        // Clear existing data
        await db.clearStore('campaigns');
        if (db.db.objectStoreNames.contains('accountRelationships')) await db.clearStore('accountRelationships');
        await db.clearStore('campaignMembers');
        await db.clearStore('personAccounts');
        await db.clearStore('leads');
        await db.clearStore('territories');
        await db.clearStore('territoryMembers');
        await db.clearStore('users');
        if (db.db.objectStoreNames.contains('referrals')) await db.clearStore('referrals');
        if (db.db.objectStoreNames.contains('opportunities')) await db.clearStore('opportunities');
        if (db.db.objectStoreNames.contains('activities')) await db.clearStore('activities');
        if (db.db.objectStoreNames.contains('loans')) await db.clearStore('loans');
        if (db.db.objectStoreNames.contains('offers')) await db.clearStore('offers');
        if (db.db.objectStoreNames.contains('borrowers')) await db.clearStore('borrowers');
        if (db.db.objectStoreNames.contains('cases')) await db.clearStore('cases');
        if (db.db.objectStoreNames.contains('examsRequested')) await db.clearStore('examsRequested');
        if (db.db.objectStoreNames.contains('caseTeamMembers')) await db.clearStore('caseTeamMembers');
        if (db.db.objectStoreNames.contains('caseContactRoles')) await db.clearStore('caseContactRoles');

        console.log('Cleared existing data');

        // Create Users (Recruiters)
        const users = [
            { name: 'John Smith', email: 'john.smith@example.com', role: 'Recruiter', region: 'Northeast' },
            { name: 'Sarah Johnson', email: 'sarah.johnson@example.com', role: 'Recruiter', region: 'Southeast' },
            { name: 'Michael Brown', email: 'michael.brown@example.com', role: 'Recruiter', region: 'Midwest' },
            { name: 'Emily Davis', email: 'emily.davis@example.com', role: 'Recruiter', region: 'West' },
            { name: 'David Wilson', email: 'david.wilson@example.com', role: 'Manager', region: 'National' }
        ];

        const userIds = [];
        for (const user of users) {
            const id = await db.add('users', user);
            userIds.push(id);
        }

        console.log('Created users:', userIds.length);

        // Create Territories
        const territories = [
            { type: 'AR Territory', code: '010', name: 'Northeast Region', region: 'Northeast' },
            { type: 'AR Territory', code: '020', name: 'Southeast Region', region: 'Southeast' },
            { type: 'AR Territory', code: '030', name: 'Midwest Region', region: 'Midwest' },
            { type: 'AR Territory', code: '040', name: 'West Region', region: 'West' }
        ];

        const territoryIds = [];
        for (const territory of territories) {
            const id = await db.add('territories', territory);
            territoryIds.push(id);
        }

        console.log('Created territories:', territoryIds.length);

        // Create Territory Members (assign users to territories)
        for (let i = 0; i < 4; i++) {
            await db.add('territoryMembers', {
                territoryId: territoryIds[i],
                userId: userIds[i],
                role: 'Owner'
            });
        }

        console.log('Created territory members');

        // Create Person Accounts (Prospects/Advisors)
        const firstNames = ['James', 'Robert', 'Mary', 'Patricia', 'Jennifer', 'Linda', 'Michael', 'David', 'Susan', 'Jessica'];
        const lastNames = ['Anderson', 'Thompson', 'Martinez', 'Garcia', 'Rodriguez', 'Wilson', 'Moore', 'Taylor', 'Thomas', 'Jackson'];
        const firms = ['Morgan Stanley', 'Merrill Lynch', 'Wells Fargo Advisors', 'UBS', 'Raymond James', 'Edward Jones', 'LPL Financial', 'Ameriprise'];
        const states = ['NY', 'CA', 'TX', 'FL', 'IL', 'PA', 'OH', 'GA', 'NC', 'MI'];
        const registrationTypes = ['RIA', 'Broker-Dealer', 'Hybrid', 'Insurance'];

        const persons = [];
        for (let i = 0; i < 50; i++) {
            const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
            const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];

            // Person type / termination reason (eligibility §7.1) and DISAR review (§4):
            // ~70% prospects, ~15% allowed former advisors, ~15% ineligible former advisors.
            const typeRoll = Math.random();
            let pType, termReason;
            if (typeRoll < 0.70) { pType = 'Prospect'; termReason = null; }
            else if (typeRoll < 0.85) { pType = 'Former Advisor'; termReason = ['Voluntary','Retired','Relocation'][Math.floor(Math.random()*3)]; }
            else { pType = 'Former Advisor'; termReason = 'For Cause'; } // ineligible
            // DISAR review: ~half accepted
            const reviewStatus = Math.random() < 0.5 ? 'Accept' : 'Pending';

            const person = {
                crd: `CRD${100000 + i}`,
                firstName: firstName,
                lastName: lastName,
                type: pType,
                terminationReason: termReason,
                disarReviewStatus: reviewStatus,
                email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@example.com`,
                phone: `555-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`,
                firmName: firms[Math.floor(Math.random() * firms.length)],
                registrationType: registrationTypes[Math.floor(Math.random() * registrationTypes.length)],
                aum: Math.floor(Math.random() * 500000000) + 10000000, // $10M - $500M
                gdc: Math.floor(Math.random() * 2000000) + 100000, // $100K - $2M
                state: states[Math.floor(Math.random() * states.length)],
                zip: `${Math.floor(Math.random() * 90000) + 10000}`,
                city: 'Sample City',
                street: `${Math.floor(Math.random() * 9999) + 1} Main Street`,
                wallOff: false,
                activeISCase: false,
                activeAR: false,
                activeISAR: false,
                activeDISAR: false,
                createdDate: new Date().toISOString()
            };
            persons.push(person);
        }

        const personIds = [];
        for (const person of persons) {
            const id = await db.add('personAccounts', person);
            personIds.push(id);
        }

        console.log('Created person accounts:', personIds.length);

        // Create Sample Campaigns
        const campaigns = [
            {
                name: 'Q1 2026 AR High Net Worth Campaign',
                recordType: 'AR',
                status: 'Active',
                position: 'Financial Advisor',
                cadence: 'Weekly Email + Monthly Call',
                distributionType: 'Territory',
                bypassFlows: false,
                filterOne: { field: 'aum', operator: 'greaterThan', value: '50000000' },
                filterTwo: { field: 'registrationType', operator: 'equals', value: 'RIA' },
                filterLogic: '1 AND 2',
                quotas: [
                    { territoryId: territoryIds[0], quota: 25 },
                    { territoryId: territoryIds[1], quota: 25 },
                    { territoryId: territoryIds[2], quota: 25 },
                    { territoryId: territoryIds[3], quota: 25 }
                ]
            },
            {
                name: 'ISAR Institution Solutions Campaign',
                recordType: 'ISAR',
                status: 'Draft',
                position: 'Institution Advisor',
                cadence: 'Bi-weekly Outreach',
                distributionType: 'Territory',
                bypassFlows: false,
                filterOne: { field: 'firmName', operator: 'contains', value: 'Morgan' },
                filterLogic: '1',
                quotas: [
                    { territoryId: territoryIds[0], quota: 10 },
                    { territoryId: territoryIds[1], quota: 10 }
                ]
            },
            {
                name: 'DISAR West Coast Targeted Campaign',
                recordType: 'DISAR',
                status: 'Active',
                position: 'Senior Financial Advisor',
                cadence: 'Monthly Executive Briefing',
                distributionType: 'Territory',
                bypassFlows: false,
                filterOne: { field: 'state', operator: 'equals', value: 'CA' },
                filterTwo: { field: 'gdc', operator: 'greaterThan', value: '500000' },
                filterLogic: '1 AND 2',
                quotas: [
                    { territoryId: territoryIds[3], quota: 20 }
                ]
            },
            {
                name: 'IS Enterprise Solutions Q2 Campaign',
                recordType: 'IS',
                status: 'Draft',
                position: 'VP Wealth Management',
                cadence: 'Quarterly Executive Meeting',
                distributionType: 'Manual',
                bypassFlows: false,
                filterOne: { field: 'aum', operator: 'greaterThan', value: '100000000' },
                filterLogic: '1',
                quotas: [
                    { territoryId: territoryIds[0], quota: 5 },
                    { territoryId: territoryIds[1], quota: 5 }
                ]
            },
            {
                name: 'AR Mid-Market Advisor Recruiting',
                recordType: 'AR',
                status: 'Active',
                position: 'Financial Advisor',
                cadence: 'Weekly Email Sequence',
                distributionType: 'Territory',
                bypassFlows: false,
                filterOne: { field: 'aum', operator: 'greaterThan', value: '25000000' },
                filterTwo: { field: 'aum', operator: 'lessThan', value: '75000000' },
                filterThree: { field: 'registrationType', operator: 'equals', value: 'Hybrid' },
                filterLogic: '1 AND 2 AND 3',
                quotas: [
                    { territoryId: territoryIds[0], quota: 15 },
                    { territoryId: territoryIds[1], quota: 15 },
                    { territoryId: territoryIds[2], quota: 15 },
                    { territoryId: territoryIds[3], quota: 15 }
                ]
            },
            {
                name: 'ISAR Regional Bank Partnership',
                recordType: 'ISAR',
                status: 'Closed',
                position: 'Relationship Manager',
                cadence: 'Direct Outreach',
                distributionType: 'Territory',
                bypassFlows: true,
                filterOne: { field: 'firmName', operator: 'contains', value: 'Wells Fargo' },
                filterLogic: '1',
                quotas: [
                    { territoryId: territoryIds[0], quota: 5 }
                ]
            }
        ];

        const campaignIds = [];
        for (const campaign of campaigns) {
            const created = await campaignManager.createCampaign(campaign);
            campaignIds.push(created.id);
        }

        // Build a sample 3-level hierarchy (Blueprint §5.1):
        // L1: "Q1 2026 AR High Net Worth" → L2: "AR Mid-Market" → L3: new grandchild.
        try {
            await campaignManager.reparentCampaign(campaignIds[4], campaignIds[0]); // AR Mid-Market under Q1 AR (L2)
            const l3 = await campaignManager.createCampaign({
                name: 'AR Northeast Sub-Segment (L3)',
                recordType: 'AR',
                position: null, // should inherit from L2 parent via cascade
                distributionType: 'User',
                userDistribution: [],
                parentId: campaignIds[4]
            });
            campaignIds.push(l3.id);
            console.log('Built sample hierarchy: L1', campaignIds[0], '→ L2', campaignIds[4], '→ L3', l3.id);

            // Seed the L1 member pool so L2/L3 have members to distribute (§7.1).
            const poolRes = await campaignManager.addMembersByFilter(campaignIds[0]);
            console.log('Seeded L1 member pool:', poolRes);
        } catch (hErr) {
            console.error('Failed to build sample hierarchy / seed pool:', hErr);
        }

        console.log('Created campaigns:', campaigns.length + 1);

        // Create Sample Referrals (exercise auto-matching §7.1)
        if (typeof leadManager !== 'undefined' && leadManager) {
            try {
                const allPersons = await db.getAll('personAccounts');
                const p0 = allPersons[0], p1 = allPersons[1], p2 = allPersons[2];

                // ORF referral matched by CRD
                await leadManager.createReferral({
                    recordType: 'ORF_Referral',
                    referralCRDNumber: p0.crd,
                    referralEmail: p0.email,
                    referralCellPhone: p0.phone,
                    orfContact: 'Patricia Nguyen',
                    orfAccount: 'Elite Recruiting Partners',
                    position: 'Financial Advisor',
                    ownerId: userIds[0],
                    notes: 'Top-tier advisor, strong AUM.'
                });

                // Advisor referral matched by email
                await leadManager.createReferral({
                    recordType: 'Advisor_Referral',
                    referralEmail: p1.email,
                    advisorMasterRepID: 'REP55512',
                    advisorEmail: 'referring.advisor@firm.com',
                    position: 'Financial Advisor',
                    ownerId: userIds[1],
                    notes: 'Referred by a current advisor.'
                });

                // Internal referral (no auto-match)
                await leadManager.createReferral({
                    recordType: 'InternalReferral',
                    referralEmail: p2.email,
                    internalReferrer: userIds[4],
                    position: 'Institution Advisor',
                    ownerId: userIds[2],
                    notes: 'Internal employee submission.'
                });

                // Unmatched ORF referral + assign to generate acceptance task (§9)
                const unmatched = await leadManager.createReferral({
                    recordType: 'ORF_Referral',
                    referralEmail: 'unknown.prospect@newfirm.com',
                    referralCellPhone: '555-9999',
                    orfContact: 'Marcus Lee',
                    orfAccount: 'Summit Talent Group',
                    ownerId: userIds[3]
                });
                await leadManager.assignReferral(unmatched.id);

                console.log('Created sample referrals');
            } catch (refErr) {
                console.error('Failed to seed referrals:', refErr);
            }
        }

        // Create sample Opportunities (Blueprint opportunity-management-blueprint.md)
        if (typeof opportunityManager !== 'undefined' && opportunityManager) {
            try {
                const allPersons = await db.getAll('personAccounts');
                const stages = ['1 - Discovery', '2 - Solutioning', '3 - Closing', '4 - Committed'];
                const affiliations = ['Core', 'RIA', 'Advisor Networks', 'Strategic Wealth'];
                const recordTypes = ['AR', 'ISAR', 'DISAR', 'IS'];

                // Create 10 sample individual opportunities
                for (let i = 0; i < 10; i++) {
                    const person = allPersons[i + 5]; // Skip first few for group
                    const stage = stages[Math.floor(Math.random() * stages.length)];
                    const recordType = recordTypes[Math.floor(Math.random() * recordTypes.length)];
                    const affiliation = affiliations[Math.floor(Math.random() * affiliations.length)];

                    const opp = await opportunityManager.createOpportunity({
                        recordType: recordType,
                        accountId: person.id,
                        ownerId: userIds[Math.floor(Math.random() * 4)],
                        affiliationModel: affiliation
                    });

                    // Update stage and some gate fields
                    const updates = { stageName: stage, stageChangeDate: new Date().toISOString() };
                    if (stage !== '1 - Discovery') {
                        updates.affiliationModelDetails = 'Sample details';
                        updates.iTATDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                        updates.iTATConfidenceRating = ['High', 'Medium', 'Low'][Math.floor(Math.random() * 3)];
                    }
                    if (['3 - Closing', '4 - Committed'].includes(stage)) {
                        updates.approvedExpectedAUM = person.aum * 0.8;
                        updates.offerLetterSent = true;
                        updates.kitReceivedDate = new Date().toISOString().split('T')[0];
                    }
                    if (stage === '4 - Committed') {
                        updates.committedToJoin = true;
                        updates.signedOfferLetterReceived = true;
                        updates.targetTATDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                    }
                    // Mark some as unhealthy for demo
                    if (i % 4 === 0) {
                        updates.healthyPipeline = false;
                        updates.stageChangeDate = new Date(Date.now() - 150 * 24 * 60 * 60 * 1000).toISOString();
                    }
                    await opportunityManager.updateOpportunity(opp.id, updates);

                    // Add some DD activities
                    if (Math.random() > 0.5) {
                        await opportunityManager.createDueDiligenceActivity(opp.id, {
                            type: 'Task',
                            subject: 'Advisor Solutions',
                            description: 'Initial discovery call',
                            dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
                        });
                    }
                }

                // Create a sample AR Group opportunity
                const groupResult = await opportunityManager.createGroupOpportunity({
                    primaryAdvisorId: allPersons[0].id,
                    secondaryAdvisorIds: [allPersons[1].id, allPersons[2].id],
                    groupStage: '2 - Solutioning',
                    ownerId: userIds[0]
                });
                // Update group fields
                await opportunityManager.updateOpportunity(groupResult.group.id, {
                    affiliationModel: 'Core',
                    affiliationModelDetails: 'Team join from competitor',
                    iTATDate: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                    iTATConfidenceRating: 'High'
                });

                console.log('Created sample opportunities:', 10, '+ 1 group with', groupResult.children.length, 'children');

                // Create a specific "Closed - Joined" AR opportunity for E2E testing
                const joinedPerson = allPersons[20]; // Pick a prospect for this
                const joinedOpp = await opportunityManager.createOpportunity({
                    recordType: 'AR',
                    accountId: joinedPerson.id,
                    ownerId: userIds[0],
                    affiliationModel: 'Core'
                });
                // Set all gate requirements and close as Joined
                await opportunityManager.updateOpportunity(joinedOpp.id, {
                    stageName: 'Closed - Joined',
                    stageChangeDate: new Date().toISOString(),
                    affiliationModelDetails: 'Full transition from competitor',
                    iTATDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                    iTATConfidenceRating: 'High',
                    approvedExpectedAUM: joinedPerson.aum * 0.9,
                    offerLetterSent: true,
                    kitReceivedDate: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                    signedOfferLetterReceived: true,
                    targetTATDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                    committedToJoin: true,
                    hireDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                    healthyPipeline: true,
                    isClosed: true
                });
                console.log('Created Closed-Joined AR opportunity for E2E testing:', joinedOpp.id);

                // Create sample loans linked to some opportunities
                if (db.db.objectStoreNames.contains('loans')) {
                    const allOpps = await db.getAll('opportunities');
                    // Include funding phase statuses
                    const loanStatuses = [
                        'Initiated', 'Underwriting', 'Approved', 'Offer Extended', 'Accepted',
                        'Documentation Sent', 'Documentation Signed', 'Funding Review', 'Amendment Needed', 'Funded'
                    ];

                    // Create loans for first 10 opportunities
                    for (let i = 0; i < Math.min(10, allOpps.length); i++) {
                        const opp = allOpps[i];
                        const status = loanStatuses[i % loanStatuses.length];
                        const loanType = opp.recordType === 'AR Group' ? 'ARGroup' : (opp.recordType === 'IS' ? 'IS' : (opp.recordType === 'ISAR' || opp.recordType === 'DISAR' ? 'ISARDISAR' : 'AR'));
                        const subtype = opp.recordType === 'AR Group' ? 'AR' : (opp.recordType || 'AR');

                        // Funding phase fields
                        const isInFunding = ['Accepted', 'Documentation Sent', 'Documentation Signed', 'Funding Review', 'Amendment Needed', 'Funded'].includes(status);
                        const fundingAmount = isInFunding ? (450000 + (i * 100000)) : 0;

                        const loan = {
                            name: `APP-10000${i + 1}`,
                            loanType: loanType,
                            loanSubtype: subtype,
                            status: status,
                            loanPurpose: 'TA',
                            advisorId: opp.account,
                            opportunityId: opp.id,
                            ownerId: userIds[i % userIds.length],
                            highestTAAmount: 500000 + (i * 100000),
                            fundingAmount: fundingAmount,
                            termYears: 9,
                            interestRate: 4.5,
                            expirationLogic: 'Auto',
                            daysUntilExpiration: 30,
                            noOfAdvisors: loanType === 'ARGroup' ? 3 : 1,
                            // Funding phase fields
                            acceptedDate: isInFunding ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString() : null,
                            fundingInitiatedDate: ['Documentation Sent', 'Documentation Signed', 'Funding Review', 'Funded'].includes(status) ? new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString() : null,
                            documentationSentDate: ['Documentation Sent', 'Documentation Signed', 'Funding Review', 'Amendment Needed', 'Funded'].includes(status) ? new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString() : null,
                            documentationSignedDate: ['Documentation Signed', 'Funding Review', 'Funded'].includes(status) ? new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString() : null,
                            fundedDate: status === 'Funded' ? new Date().toISOString() : null,
                            eSignatureStatus: status === 'Documentation Sent' ? 'Sent' :
                                             status === 'Documentation Signed' ? 'Signed' :
                                             status === 'Funding Review' ? 'Signed' :
                                             status === 'Funded' ? 'Signed' :
                                             status === 'Amendment Needed' ? 'Voided' : 'Not Started',
                            fundingLoanType: isInFunding ? 'Standard' : null,
                            amendmentReason: status === 'Amendment Needed' ? 'Terms need revision per advisor request' : null,
                            servicingLoanId: status === 'Funded' ? `SL-APP-10000${i + 1}` : null,
                            createdDate: new Date().toISOString(),
                            lastModifiedDate: new Date().toISOString()
                        };

                        const loanId = await db.add('loans', loan);

                        // Create offer for loans that are Approved or beyond
                        const offerStatuses = ['Approved', 'Offer Extended', 'Accepted', 'Documentation Sent', 'Documentation Signed', 'Funding Review', 'Amendment Needed', 'Funded'];
                        if (offerStatuses.includes(status)) {
                            const offerStatus = status === 'Approved' ? 'Approved' :
                                                status === 'Offer Extended' ? 'Offer Extended' :
                                                ['Documentation Sent', 'Amendment Needed'].includes(status) ? 'Documentation Sent' :
                                                ['Documentation Signed', 'Funding Review'].includes(status) ? 'Documentation Signed' :
                                                status === 'Funded' ? 'Funded' : 'Accepted';
                            await db.add('offers', {
                                name: `OF10000${i + 1}-F1`,
                                loanId: loanId,
                                offerType: 'Upfront',
                                status: offerStatus,
                                approvedAmount: loan.highestTAAmount,
                                acceptedAmount: isInFunding ? loan.highestTAAmount * 0.9 : null,
                                loanTerm: 9,
                                interestRate: 4.5,
                                lookbackPeriods: 2,
                                lookbackPeriod: 12,
                                createdDate: new Date().toISOString(),
                                lastModifiedDate: new Date().toISOString()
                            });
                        }
                    }

                    console.log('Created sample loans:', Math.min(10, allOpps.length));

                    // Create a specific AR loan with Offer Extended for E2E testing (linked to Closed-Joined opp)
                    const joinedOppForLoan = (await db.getAll('opportunities')).find(o => o.stageName === 'Closed - Joined' && o.recordType === 'AR');
                    if (joinedOppForLoan) {
                        const e2eLoan = {
                            name: 'APP-E2E001',
                            loanType: 'AR',
                            loanSubtype: 'AR',
                            status: 'Offer Extended',
                            loanPurpose: 'TA',
                            advisorId: joinedOppForLoan.account,
                            opportunityId: joinedOppForLoan.id,
                            ownerId: userIds[0],
                            highestTAAmount: 750000,
                            fundingAmount: 0,
                            termYears: 9,
                            interestRate: 4.5,
                            expirationLogic: 'Auto',
                            daysUntilExpiration: 30,
                            noOfAdvisors: 1,
                            createdDate: new Date().toISOString(),
                            lastModifiedDate: new Date().toISOString()
                        };
                        const e2eLoanId = await db.add('loans', e2eLoan);

                        // Create Offer Extended offer for this loan
                        await db.add('offers', {
                            name: 'OF-E2E001-F1',
                            loanId: e2eLoanId,
                            offerType: 'Upfront',
                            status: 'Offer Extended',
                            approvedAmount: 750000,
                            loanTerm: 9,
                            interestRate: 4.5,
                            lookbackPeriods: 2,
                            lookbackPeriod: 12,
                            offerExtendedDate: new Date().toISOString(),
                            offerExpirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
                            createdDate: new Date().toISOString(),
                            lastModifiedDate: new Date().toISOString()
                        });
                        console.log('Created E2E test AR loan with Offer Extended:', e2eLoanId);
                    }
                }

                // ==================== CREATE SAMPLE CASES ====================
                if (typeof CaseManager !== 'undefined' && db.db.objectStoreNames.contains('cases')) {
                    // Get opportunities and persons for cases
                    const allOppsForCases = await db.getAll('opportunities');
                    const allPersonsForCases = await db.getAll('personAccounts');
                    // For testing, treat "4 - Committed" as equivalent to Closed - Joined for case creation
                    // Also include "Closed - Joined" if any exist
                    const joinedOpps = allOppsForCases.filter(o => o.stageName === 'Closed - Joined' || o.stageName === '4 - Committed');
                    const otherOpps = allOppsForCases.filter(o => !['Closed - Joined', '4 - Committed'].includes(o.stageName)).slice(0, 3);

                    // Case constants (match CaseManager)
                    const caseTypes = ['Registered', 'To Be Registered', 'Non-Registered'];
                    const brStatuses = ['Pending', 'Assigned to Background Analyst', 'Approved', 'Pending Supervision Review'];
                    const obaStatuses = ['Pending BTP', 'Waiting Advisor', 'OBA Review Completed'];
                    const mrrStatuses = ['Pending', 'In Progress', 'Complete'];

                    let caseCounter = 100000;
                    const casesToCreate = [...joinedOpps, ...otherOpps];

                    for (let i = 0; i < casesToCreate.length; i++) {
                        const opp = casesToCreate[i];
                        const isJoined = opp.stageName === 'Closed - Joined' || opp.stageName === '4 - Committed';
                        const account = allPersonsForCases.find(p => p.id === opp.account);

                        // Determine case status based on opportunity stage
                        let caseStatus;
                        if (isJoined) {
                            caseStatus = i < 2 ? 'Transition Complete' :
                                         i < 4 ? 'Actively Transitioning' : 'Actively Onboarding';
                        } else {
                            caseStatus = i < 1 ? 'Actively Onboarding' : 'Preparing for Onboarding';
                        }

                        const caseType = caseTypes[i % caseTypes.length];
                        const brStatus = isJoined ? 'Approved' : brStatuses[i % brStatuses.length];
                        const obaStatus = isJoined ? 'OBA Review Completed' : obaStatuses[i % obaStatuses.length];
                        const mrrStatus = isJoined ? 'Complete' : mrrStatuses[i % mrrStatuses.length];

                        caseCounter++;
                        const caseData = {
                            caseNumber: `CASE-${caseCounter}`,
                            subject: `Onboarding - ${account ? account.firstName + ' ' + account.lastName : 'Advisor ' + i}`,
                            status: caseStatus,
                            caseType: caseType,
                            recordType: opp.recordType,
                            opportunityId: opp.id,
                            accountId: opp.account,
                            ownerId: userIds[i % userIds.length],
                            preferredName: account ? account.firstName : '',
                            emailKit: account ? `${account.firstName.toLowerCase()}.${account.lastName.toLowerCase()}@email.com` : '',
                            cellPhoneKit: `555-${String(1000 + i).padStart(4, '0')}`,
                            homeAddress: `${100 + i} Main Street, City, ST 12345`,
                            affiliationType: ['W2', '1099', 'Hybrid'][i % 3],
                            approvedAffiliationType: isJoined ? ['W2', '1099', 'Hybrid'][i % 3] : '',
                            crdNumber: account ? account.crd : `CRD${100000 + i}`,
                            repId: isJoined ? `REP${1000 + i}` : '',
                            brokerDealer: 'Raymond James',
                            backgroundReviewStatus: brStatus,
                            backgroundReviewStatusDate: brStatus !== 'Pending' ? new Date().toISOString().split('T')[0] : '',
                            backgroundApprovalDate: brStatus === 'Approved' ? new Date().toISOString().split('T')[0] : '',
                            obaReviewStatus: obaStatus,
                            obaReviewStatusDate: obaStatus !== 'Pending BTP' ? new Date().toISOString().split('T')[0] : '',
                            mrrStatus: mrrStatus,
                            mrrStatusDate: mrrStatus !== 'Pending' ? new Date().toISOString().split('T')[0] : '',
                            formU4Status: isJoined ? 'Approved' : 'Pending',
                            dateOfHireAffiliation: isJoined ? new Date(Date.now() - (30 - i * 5) * 24 * 60 * 60 * 1000).toISOString().split('T')[0] : '',
                            targetTATDate: new Date(Date.now() + (60 + i * 10) * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                            kitReceivedDate: new Date(Date.now() - (60 + i * 5) * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                            additionalInfoRequired: brStatus.includes('Pending') ? 'Yes' : 'No',
                            bauReadiness: caseStatus === 'Transition Complete' ? 'Accepted by Acclimation' : '',
                            opportunityRecordTypeName: opp.recordType,
                            createdDate: new Date().toISOString(),
                            lastModifiedDate: new Date().toISOString()
                        };

                        const caseId = await db.add('cases', caseData);

                        // Add exams for To Be Registered cases
                        if (caseType === 'To Be Registered') {
                            const examTypes = ['SIE', '7', '66'];
                            for (let j = 0; j < examTypes.length; j++) {
                                await db.add('examsRequested', {
                                    caseId: caseId,
                                    examType: examTypes[j],
                                    examWindowOpenDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                                    examDate: isJoined ? new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] : '',
                                    examResult: isJoined ? 'Pass' : '',
                                    attempt: 1,
                                    details: `Series ${examTypes[j]} exam`,
                                    caseRecordTypeName: caseType,
                                    opportunityRecordTypeName: opp.recordType,
                                    createdDate: new Date().toISOString()
                                });
                            }
                        }

                        // Add team members
                        const teamRoles = ['Transition Coordinator', 'Background Analyst', 'OBA Analyst'];
                        for (let k = 0; k < Math.min(2, userIds.length); k++) {
                            await db.add('caseTeamMembers', {
                                caseId: caseId,
                                userId: userIds[(i + k) % userIds.length],
                                role: teamRoles[k % teamRoles.length],
                                createdDate: new Date().toISOString(),
                                lastModifiedDate: new Date().toISOString()
                            });
                        }
                    }

                    console.log('Created sample cases:', casesToCreate.length);
                }

                // Wall-off banner sample (Opportunity blueprint §15.2): flag one
                // opportunity, then give the same advisor a second opportunity so
                // its page shows the banner.
                const seededOpps = await db.getAll('opportunities');
                const flagged = seededOpps.find(o => o.recordType === 'AR' && o.account != null && o.stageName !== 'Closed - Joined');
                if (flagged) {
                    flagged.wallOffTriggered = true;
                    await db.update('opportunities', flagged);
                    const p = await db.get('personAccounts', flagged.account);
                    await db.add('opportunities', {
                        name: `${p ? p.firstName + ' ' + p.lastName : 'Advisor'} - ISAR`,
                        recordType: 'ISAR',
                        account: flagged.account,
                        stageName: '1 - Discovery',
                        ownerId: flagged.ownerId,
                        closeDate: new Date(Date.now() + 60 * 86400000).toISOString().split('T')[0],
                        wallOffTriggered: false,
                        createdDate: new Date().toISOString(),
                        lastModifiedDate: new Date().toISOString()
                    });
                    console.log('Seeded wall-off sample on account', flagged.account);
                }
            } catch (oppErr) {
                console.error('Failed to seed opportunities:', oppErr);
            }
        }

        // BD For / Prior Firm relationships (Opportunity blueprint §15.1), with
        // deliberate duplicates so the cleanup has something to do.
        if (db.db.objectStoreNames.contains('accountRelationships')) {
            const allP = await db.getAll('personAccounts');
            const day = 86400000;
            const firms = ['Ameriprise', 'Edward Jones', 'LPL Financial', 'Morgan Stanley', 'Merrill Lynch', 'Wells Fargo Advisors'];
            let relCount = 0;
            for (let i = 0; i < Math.min(8, allP.length); i++) {
                const p = allP[i];
                const startDate = new Date(Date.now() - (400 + i * 30) * day).toISOString().split('T')[0];
                const prior = firms[(i + 2) % firms.length];
                // Current BD (newest) + 1–2 older duplicate loads of the integration
                const loads = [
                    { firm: p.firmName || firms[i % firms.length], start: new Date(Date.now() - 90 * day).toISOString().split('T')[0], age: 2 },
                    { firm: prior, start: startDate, age: 40 + i }
                ];
                if (i % 2 === 0) loads.push({ firm: prior, start: startDate, age: 120 + i });
                for (const l of loads) {
                    await db.add('accountRelationships', {
                        accountId: p.id,
                        relatedAccountName: l.firm,
                        role: 'BD For',
                        startDate: l.start,
                        priorFirm: null,
                        createdBy: 'Integration User',
                        lastModifiedDate: new Date(Date.now() - l.age * day).toISOString()
                    });
                    relCount++;
                }
                // Half the advisors also have a matching Prior Firm record → 'BD Yes'
                if (i % 2 === 0) {
                    await db.add('accountRelationships', {
                        accountId: p.id, relatedAccountName: prior, role: 'Prior Firm',
                        startDate, priorFirm: null, createdBy: 'Integration User',
                        lastModifiedDate: new Date(Date.now() - 200 * day).toISOString()
                    });
                    relCount++;
                }
            }
            console.log('Seeded account relationships:', relCount);
        }

        toastManager.success(
            `Loaded ${userIds.length} users, ${territoryIds.length} territories, ${personIds.length} prospects, ${campaigns.length} campaigns`,
            'Test Data Loaded'
        );

        await loadAllData();
    } catch (error) {
        console.error('Failed to load test data:', error);
        toastManager.error('Failed to load test data: ' + error.message, 'Error');
    } finally {
        db.hooksSuspended--;
    }
}
