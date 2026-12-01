/**
 * Debug Script for Group Loan Borrower Creation
 * Use this to diagnose why borrowers weren't created for a group loan
 */

async function debugGroupLoan(database, loanManager, opportunityManager, groupLoanId) {
    console.log('=== Debugging Group Loan Borrower Creation ===\n');

    try {
        // Step 1: Get the loan
        console.log('Step 1: Checking loan...');
        const loan = await loanManager.getLoan(groupLoanId);

        if (!loan) {
            console.error(`❌ Loan ${groupLoanId} not found!`);
            return;
        }

        console.log(`✓ Found loan: ${loan.name}`);
        console.log(`  - Type: ${loan.loanType}`);
        console.log(`  - Opportunity ID: ${loan.opportunityId}`);
        console.log(`  - Number of Advisors: ${loan.noOfAdvisors}`);
        console.log('');

        // Step 2: Check if it's a group loan
        if (loan.loanType !== 'ARGroup') {
            console.warn(`⚠️ This is not a group loan (type: ${loan.loanType})`);
            return;
        }

        // Step 3: Check borrowers
        console.log('Step 2: Checking current borrowers...');
        const borrowers = await loanManager.getBorrowersForLoan(groupLoanId);
        console.log(`Found ${borrowers.length} borrowers`);

        if (borrowers.length > 0) {
            borrowers.forEach((b, i) => {
                console.log(`  Borrower ${i + 1}:`);
                console.log(`    - Advisor ID: ${b.advisorId}`);
                console.log(`    - AUM Split: ${b.splitOfTotalAUM}%`);
                console.log(`    - GDC Split: ${b.splitOfTotalGDC}%`);
            });
        }
        console.log('');

        // Step 4: Check if opportunityId is set
        if (!loan.opportunityId) {
            console.error('❌ Loan has no opportunityId!');
            console.error('   Solution: The loan must be linked to a Group Opportunity.');
            return;
        }

        // Step 5: Check the Group Opportunity
        console.log('Step 3: Checking Group Opportunity...');
        const groupOpp = await opportunityManager.getOpportunity(loan.opportunityId);

        if (!groupOpp) {
            console.error(`❌ Group Opportunity ${loan.opportunityId} not found!`);
            return;
        }

        console.log(`✓ Found opportunity: ${groupOpp.name}`);
        console.log(`  - Record Type: ${groupOpp.recordType}`);
        console.log(`  - Stage: ${groupOpp.stageName}`);
        console.log('');

        // Step 6: Check child opportunities
        console.log('Step 4: Checking child opportunities...');
        const childOpps = await opportunityManager.getChildOpportunities(loan.opportunityId);

        console.log(`Found ${childOpps.length} child opportunities`);

        if (childOpps.length === 0) {
            console.error('❌ No child opportunities found!');
            console.error('   Solution: The Group Opportunity needs to have child opportunities.');
            console.error('   Each child opportunity represents one Prospect/Advisor in the group.');
            return;
        }

        console.log('');
        console.log('Child Opportunities:');
        for (let i = 0; i < childOpps.length; i++) {
            const child = childOpps[i];
            console.log(`  ${i + 1}. ${child.name}`);
            console.log(`     - ID: ${child.id}`);
            console.log(`     - Account ID: ${child.account || 'NOT SET'}`);
            console.log(`     - Stage: ${child.stageName}`);

            if (!child.account) {
                console.error(`     ❌ Missing account! This child won't create a borrower.`);
            } else {
                // Check if account exists
                const account = await opportunityManager.getAccount(child.account);
                if (account) {
                    console.log(`     ✓ Account: ${account.firstName} ${account.lastName}`);
                } else {
                    console.error(`     ❌ Account ${child.account} not found in database!`);
                }
            }
        }
        console.log('');

        // Step 7: Provide diagnosis
        console.log('=== Diagnosis ===');

        const childrenWithAccounts = childOpps.filter(c => c.account);

        if (childrenWithAccounts.length === 0) {
            console.error('❌ ISSUE FOUND: No child opportunities have accounts linked!');
            console.error('   Solution: Link each child opportunity to a Prospect account.');
        } else if (childrenWithAccounts.length !== childOpps.length) {
            console.warn(`⚠️ PARTIAL ISSUE: Only ${childrenWithAccounts.length} of ${childOpps.length} children have accounts.`);
            console.warn('   Solution: Link remaining child opportunities to Prospect accounts.');
        } else {
            console.log(`✓ All ${childOpps.length} child opportunities have accounts linked.`);

            if (borrowers.length === 0) {
                console.error('❌ ISSUE: Child opportunities exist but no borrowers were created!');
                console.error('   Possible causes:');
                console.error('   1. opportunityManager was not passed to createLoan()');
                console.error('   2. An error occurred during borrower creation (check console)');
                console.error('');
                console.error('   Solution: Manually create borrowers using:');
                console.log('');
                console.log('   // For each Prospect:');
                childrenWithAccounts.forEach((child, i) => {
                    console.log(`   await loanManager.addBorrower('${groupLoanId}', {`);
                    console.log(`       advisorId: '${child.account}',`);
                    console.log(`       splitOfTotalAUM: ${Math.round(100/childrenWithAccounts.length)},`);
                    console.log(`       splitOfTotalGDC: ${Math.round(100/childrenWithAccounts.length)}`);
                    console.log(`   });`);
                });
            } else if (borrowers.length < childrenWithAccounts.length) {
                console.warn(`⚠️ Only ${borrowers.length} of ${childrenWithAccounts.length} borrowers were created.`);
                console.warn('   Some borrowers may have failed during creation.');
            } else {
                console.log('✓ Everything looks correct!');
            }
        }

        return {
            loan,
            groupOpportunity: groupOpp,
            childOpportunities: childOpps,
            borrowers,
            childrenWithAccounts: childrenWithAccounts.length,
            diagnosis: borrowers.length === childrenWithAccounts.length ? 'OK' : 'MISSING_BORROWERS'
        };

    } catch (error) {
        console.error('❌ Debug script error:', error);
        console.error(error.stack);
        return { error: error.message };
    }
}

// Quick fix function to manually add missing borrowers
async function fixGroupLoanBorrowers(database, loanManager, opportunityManager, groupLoanId) {
    console.log('=== Fixing Group Loan Borrowers ===\n');

    try {
        const loan = await loanManager.getLoan(groupLoanId);
        if (!loan || !loan.opportunityId) {
            console.error('Invalid loan or missing opportunityId');
            return;
        }

        const childOpps = await opportunityManager.getChildOpportunities(loan.opportunityId);
        const childrenWithAccounts = childOpps.filter(c => c.account);

        if (childrenWithAccounts.length === 0) {
            console.error('No child opportunities with accounts found!');
            return;
        }

        const equalSplit = Math.round(100 / childrenWithAccounts.length * 100) / 100;
        let created = 0;

        for (const childOpp of childrenWithAccounts) {
            const account = await opportunityManager.getAccount(childOpp.account);

            await loanManager.addBorrower(groupLoanId, {
                advisorId: childOpp.account,
                priorFirm: account?.firmCRD || account?.currentFirm || '',
                priorFirmType: account?.firmType || '',
                splitOfTotalAUM: equalSplit,
                splitOfTotalGDC: equalSplit,
                subLoanSplit: equalSplit,
                backendSplit: equalSplit,
                repayableSplit: equalSplit,
                aumAttributable: childOpp.unverifiedAUM || 0,
                advisory: 0
            });

            created++;
            console.log(`✓ Created borrower ${created}: ${account?.firstName} ${account?.lastName}`);
        }

        console.log(`\n✓ Successfully created ${created} borrowers!`);

        const borrowers = await loanManager.getBorrowersForLoan(groupLoanId);
        return { success: true, borrowersCreated: created, totalBorrowers: borrowers.length };

    } catch (error) {
        console.error('Error fixing borrowers:', error);
        return { success: false, error: error.message };
    }
}

// Export for use
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { debugGroupLoan, fixGroupLoanBorrowers };
}
