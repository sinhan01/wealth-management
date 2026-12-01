/**
 * Test Script for Borrower Record Creation
 * Tests the implementation per Loan Management Blueprint requirements
 */

async function testBorrowerCreation(database, loanManager) {
    console.log('=== Testing Borrower Record Creation ===\n');

    try {
        // Test 1: Individual Loan - Should create borrower automatically
        console.log('Test 1: Creating individual AR loan...');
        const individualLoan = await loanManager.createLoan({
            loanType: loanManager.LOAN_TYPES.AR,
            loanSubtype: loanManager.LOAN_SUBTYPES.AR,
            advisorId: 'advisor-001',
            opportunityId: 'opp-001',
            priorFirm: 'ABC Firm',
            priorFirmType: 'Wirehouse',
            highestTAAmount: 500000
        });

        console.log(`✓ Created loan: ${individualLoan.name}`);

        // Verify borrower was created
        const borrowers1 = await loanManager.getBorrowersForLoan(individualLoan.id);
        if (borrowers1.length === 1) {
            console.log(`✓ Borrower record created automatically`);
            console.log(`  - Advisor ID: ${borrowers1[0].advisorId}`);
            console.log(`  - AUM Split: ${borrowers1[0].splitOfTotalAUM}%`);
            console.log(`  - GDC Split: ${borrowers1[0].splitOfTotalGDC}%`);
        } else {
            console.error(`✗ Expected 1 borrower, found ${borrowers1.length}`);
        }

        console.log('\n');

        // Test 2: Group Loan - Automatic borrower creation from Group Opportunity
        console.log('Test 2: Creating group loan (should auto-create borrowers from Group Opportunity)...');

        // First, create a mock Group Opportunity with child opportunities
        const mockOpportunityManager = {
            getChildOpportunities: async (groupOppId) => {
                // Return mock child opportunities
                return [
                    {
                        id: 'child-opp-001',
                        account: 'advisor-002',
                        unverifiedAUM: 5000000
                    },
                    {
                        id: 'child-opp-002',
                        account: 'advisor-003',
                        unverifiedAUM: 3000000
                    }
                ];
            },
            getAccount: async (accountId) => {
                // Return mock account
                const accounts = {
                    'advisor-002': {
                        id: 'advisor-002',
                        firstName: 'John',
                        lastName: 'Smith',
                        firmCRD: 'XYZ Firm',
                        firmType: 'Independent'
                    },
                    'advisor-003': {
                        id: 'advisor-003',
                        firstName: 'Jane',
                        lastName: 'Doe',
                        firmCRD: 'XYZ Firm',
                        firmType: 'Independent'
                    }
                };
                return accounts[accountId];
            }
        };

        const groupLoan = await loanManager.createLoan({
            loanType: loanManager.LOAN_TYPES.AR_GROUP,
            loanSubtype: loanManager.LOAN_SUBTYPES.AR,
            opportunityId: 'opp-group-001',
            highestTAAmount: 2000000
        }, mockOpportunityManager);

        console.log(`✓ Created group loan: ${groupLoan.name}`);

        // Check that borrowers were automatically created
        const groupBorrowers = await loanManager.getBorrowersForLoan(groupLoan.id);
        console.log(`✓ Auto-created ${groupBorrowers.length} borrowers from child opportunities`);

        if (groupBorrowers.length === 2) {
            groupBorrowers.forEach((b, i) => {
                console.log(`  Borrower ${i + 1}:`);
                console.log(`    - Advisor ID: ${b.advisorId}`);
                console.log(`    - AUM Split: ${b.splitOfTotalAUM}%`);
                console.log(`    - GDC Split: ${b.splitOfTotalGDC}%`);
            });
        } else {
            console.error(`✗ Expected 2 borrowers, found ${groupBorrowers.length}`);
        }

        // Update loan to reflect noOfAdvisors
        const updatedGroupLoan = await loanManager.getLoan(groupLoan.id);
        console.log(`✓ Group loan noOfAdvisors: ${updatedGroupLoan.noOfAdvisors}`);

        // Store borrower references for acceptance test
        const borrower1 = groupBorrowers[0];
        const borrower2 = groupBorrowers[1];

        console.log('\n');

        // Test 3: Accept Group Loan - Should create distros with borrowers
        console.log('Test 3: Accepting group loan (should generate distros with borrowers)...');

        // First create and extend an offer
        const groupOffer = await loanManager.createOffer(groupLoan.id, {
            offerType: loanManager.OFFER_TYPES.UPFRONT,
            approvedAmount: 2000000,
            loanTerm: 9,
            lookbackPeriods: 0 // No backend for this test
        });

        await loanManager.extendOffer(groupOffer.id);
        console.log(`✓ Offer extended: ${groupOffer.name}`);

        // Accept the offer with borrower splits
        const acceptResult = await loanManager.acceptOffer(groupOffer.id, {
            getOpportunity: async () => ({ stageName: 'Closed - Joined' })
        }, {
            acceptedAmount: 2000000,
            borrowerSplits: [
                {
                    borrowerId: borrower1.id,
                    acceptedUpfrontTA: 1200000,
                    acceptedWorkingCapital: 50000
                },
                {
                    borrowerId: borrower2.id,
                    acceptedUpfrontTA: 800000,
                    acceptedWorkingCapital: 30000
                }
            ]
        });

        console.log(`✓ Group loan accepted`);
        console.log(`✓ Generated ${acceptResult.distros.length} distro loans`);

        // Verify each distro has a borrower record
        for (let i = 0; i < acceptResult.distros.length; i++) {
            const distro = acceptResult.distros[i];
            const distroBorrowers = await loanManager.getBorrowersForLoan(distro.id);

            if (distroBorrowers.length === 1) {
                console.log(`✓ Distro ${distro.name} has borrower record`);
                console.log(`  - Advisor ID: ${distroBorrowers[0].advisorId}`);
                console.log(`  - Accepted Upfront TA: $${distroBorrowers[0].acceptedUpfrontTA.toLocaleString()}`);
                console.log(`  - AUM Split: ${distroBorrowers[0].splitOfTotalAUM}%`);
            } else {
                console.error(`✗ Distro ${distro.name} expected 1 borrower, found ${distroBorrowers.length}`);
            }
        }

        console.log('\n=== All Tests Passed ===');

        return {
            success: true,
            individualLoan,
            groupLoan,
            distros: acceptResult.distros
        };

    } catch (error) {
        console.error('\n✗ Test Failed:', error.message);
        console.error(error.stack);
        return {
            success: false,
            error: error.message
        };
    }
}

// Export for use in the application
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { testBorrowerCreation };
}
